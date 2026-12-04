import sensible from '@fastify/sensible';
import { EDIT_CONFLICT_JOB_CODE, VIDEO_EDITED_ERROR_CODE, type Document, type VideoTrimRecipe } from '@reverie/shared';
import type { Job } from 'bullmq';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const trimQueue = vi.hoisted(() => ({ added: [] as Array<{ data: unknown; jobId: string }>, removed: [] as string[] }));

vi.mock('../db/kysely', async () => ({ db: (await import('../testing/db-proxy.js')).dbProxy.db }));
vi.mock('../config/env', async () => ({
    env: { ...(await import('../testing/upload-env.js')).testEnv, FILE_URL_SECRET: 'f'.repeat(40), FILE_URL_EXPIRES_SECONDS: 3600 },
}));
vi.mock('../queues/ocr.queue', async () => (await import('../testing/upload-env.js')).ocrQueueStub);
vi.mock('../queues/thumbnail.queue', async () => (await import('../testing/upload-env.js')).thumbnailQueueStub);
vi.mock('../queues/trim.queue', () => ({
    addTrimJob: async (data: unknown, jobId: string) => void trimQueue.added.push({ data, jobId }),
    removeTrimJob: async (jobId: string) => void trimQueue.removed.push(jobId),
}));
vi.mock('../queues/redis', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../queues/redis')>()),
    getRedisPublisher: () => ({ publish: async () => 0 }),
}));

import { getJobService } from '../jobs/job.service';
import { NonRetryableJobError } from '../jobs/job.types';
import { readDocumentMedia, toCaptureSourcePath } from '../media/media-read';
import { probeVideoFile } from '../media/video-probe';
import type { TrimJobData } from '../queues/trim.queue';
import { getStorageService } from '../services/storage.service';
import { getTrashService } from '../services/trash.service';
import { getUploadService } from '../services/upload.service';
import { findTranscodeSet, insertTranscodeSet, setTranscodeStatus } from '../transcode/repository';
import { processTrimJob } from '../workers/trim.worker';
import { processJobWithTracking } from '../workers/worker.utils';
import { describeDb, useWorld } from '../testing/tool-world.js';
import { queued, storageRoot } from '../testing/upload-env.js';
import authPlugin from './plugins/auth.js';
import errorHandler from './plugins/error-handler.js';
import multipartPlugin from './plugins/multipart.js';
import documentsRoute from './routes/documents.route.js';
import filmstripRoute from './routes/filmstrip.route.js';
import photoEditRoute from './routes/photo-edit.route.js';
import uploadRoute from './routes/upload.route.js';

const BOUNDARY = 'video-edit-test-boundary';
const CLIP_SECONDS = 10;
const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');
const trim = (start_ms: number, end_ms: number): VideoTrimRecipe => ({ kind: 'video_trim', version: 1, start_ms, end_ms });

const clipDir = mkdtempSync(join(tmpdir(), 'reverie-video-edit-'));
let clipCount = 0;

/** Five seconds of red, then five of blue, a keyframe every second. */
function encodeClip(creationTime?: string): Buffer {
    const path = join(clipDir, `clip-${++clipCount}.mp4`);
    const half = (color: string) => ['-f', 'lavfi', '-i', `color=c=${color}:s=160x96:r=25:d=5`];

    execFileSync('ffmpeg', [
        ...['-hide_banner', '-loglevel', 'error', '-y'],
        ...half('red'),
        ...half('blue'),
        ...['-f', 'lavfi', '-i', `sine=frequency=${200 + clipCount * 20}:duration=${CLIP_SECONDS}`],
        ...['-filter_complex', '[0:v][1:v]concat=n=2:v=1:a=0[v]', '-map', '[v]', '-map', '2:a'],
        ...[
            '-c:v',
            'libx264',
            '-g',
            '25',
            '-keyint_min',
            '25',
            '-sc_threshold',
            '0',
            '-pix_fmt',
            'yuv420p',
            '-c:a',
            'aac',
            '-shortest',
            ...(creationTime ? ['-metadata', `creation_time=${creationTime}`] : []),
            path,
        ],
    ]);

    return readFileSync(path);
}

/** Clips encoded before the tests, one per upload: a cut of the same pictures is the same file, and these tests count on telling videos apart. */
const CLIP_POOL_SIZE = 24;
const clipPool: Buffer[] = [];

/** A clip no other call returned, taken from the pool so that a test pays for no encoder run of its own. */
function makeClip(creationTime?: string): Buffer {
    if (creationTime) return encodeClip(creationTime);

    const clip = clipPool.pop();

    if (!clip) throw new Error('Out of prepared clips: raise CLIP_POOL_SIZE');

    return clip;
}

/** The same video with another creation time in its container, as a camera app or a re-encode would leave it. */
function withCreationTime(bytes: Buffer, creationTime: string): Buffer {
    const input = join(clipDir, `remux-in-${++clipCount}.mp4`);
    const output = join(clipDir, `remux-out-${clipCount}.mp4`);

    writeFileSync(input, bytes);
    execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', input, '-c', 'copy', '-metadata', `creation_time=${creationTime}`, output]);

    return readFileSync(output);
}

function toMultipart(name: string, bytes: Buffer, contentType: string): Buffer {
    const head = `--${BOUNDARY}\r\nContent-Disposition: form-data; name="files"; filename="${name}"\r\nContent-Type: ${contentType}\r\n\r\n`;

    return Buffer.concat([Buffer.from(head), bytes, Buffer.from(`\r\n--${BOUNDARY}--\r\n`)]);
}

/** What is stored at a path, or null when nothing is. */
async function stored(path: string): Promise<Buffer | null> {
    return getStorageService()
        .readFile(path)
        .catch(() => null);
}

describeDb('trimming a video keeps its original', () => {
    const ctx = useWorld();
    let app: FastifyInstance;
    let alice: string;

    beforeAll(async () => {
        for (let index = 0; index < CLIP_POOL_SIZE; index++) clipPool.push(encodeClip());
        app = Fastify();
        app.setValidatorCompiler(validatorCompiler);
        app.setSerializerCompiler(serializerCompiler);
        for (const plugin of [sensible, authPlugin, errorHandler, multipartPlugin, uploadRoute, documentsRoute, photoEditRoute, filmstripRoute])
            await app.register(plugin);
        await app.ready();

        alice = ctx.world().alice;
        await ctx.world().db.updateTable('users').set({ storage_quota_bytes: 1_000_000_000, storage_path: 'users/alice' }).where('id', '=', alice).execute();
    }, 60_000);
    afterAll(async () => {
        await app?.close();
        await rm(storageRoot);
        rmSync(clipDir, { recursive: true, force: true });
    });
    beforeEach(() => {
        queued.ocr.length = 0;
        queued.thumbnail.length = 0;
        trimQueue.added.length = 0;
        trimQueue.removed.length = 0;
    });

    const headers = () => ({ authorization: 'Bearer ' + app.jwt.sign({ sub: alice, email: 'x@example.test' } as never) });
    const rowOf = (id: string) => ctx.world().db.selectFrom('documents').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
    const bodyOf = (response: { body: string }) => JSON.parse(response.body) as Document;
    const detail = async (id: string) => bodyOf(await app.inject({ method: 'GET', url: `/documents/${id}`, headers: headers() }));
    const revert = (id: string) => app.inject({ method: 'DELETE', url: `/documents/${id}/edit`, headers: headers() });
    const jobsOf = (id: string) =>
        ctx
            .world()
            .db.selectFrom('processing_jobs')
            .selectAll()
            .where('target_id', '=', id)
            .where('job_type', '=', 'video_trim')
            .orderBy('created_at')
            .execute();

    /** An uploaded clip that the thumbnail worker has already measured, with an HLS set of its own. */
    async function uploaded(duration = CLIP_SECONDS, bytes = makeClip()) {
        const response = await app.inject({
            method: 'POST',
            url: '/upload',
            headers: { ...headers(), 'content-type': 'multipart/form-data; boundary=' + BOUNDARY },
            payload: toMultipart('clip.mp4', bytes, 'video/mp4'),
        });

        expect(response.statusCode).toBe(200);

        const id = (JSON.parse(response.body) as { documents: Array<{ id: string }> }).documents[0]!.id;

        await ctx
            .world()
            .db.updateTable('documents')
            .set({ duration_seconds: duration, width: 160, height: 96, transcode_status: 'complete' })
            .where('id', '=', id)
            .execute();
        queued.ocr.length = 0;
        queued.thumbnail.length = 0;

        const row = await rowOf(id);

        await seedHlsSet(row.file_hash);

        return { id, bytes, hash: sha256(bytes), row };
    }

    async function seedHlsSet(hash: string): Promise<string> {
        const path = `transcode/${hash}/master.m3u8`;

        await getStorageService().writeFile(path, Buffer.from('#EXTM3U\n'));
        await insertTranscodeSet(ctx.world().db, hash, { files: [path], rungs: [], encoder: 'test', toneMap: null, totalBytes: 8 });

        return path;
    }

    const putEdit = (id: string, body: unknown) =>
        app.inject({
            method: 'PUT',
            url: `/documents/${id}/edit`,
            headers: { ...headers(), 'content-type': 'application/json' },
            payload: JSON.stringify(body),
        });
    const request = (id: string, baseFileHash: string, recipe: VideoTrimRecipe, asCopy?: boolean) =>
        putEdit(id, { recipe, base_file_hash: baseFileHash, ...(asCopy === undefined ? {} : { as_copy: asCopy }) });

    /** Runs the queued trim like the worker does: the job row is tracked, and a failure is stored on it. */
    function runTrim(jobId: string) {
        const entry = trimQueue.added.find((added) => added.jobId === jobId);

        if (!entry) throw new Error('Not queued: ' + jobId);

        const job = { id: jobId, data: entry.data as TrimJobData, opts: { attempts: 3 } } as unknown as Job<TrimJobData>;

        return processJobWithTracking(job, processTrimJob);
    }

    async function durationOf(path: string): Promise<number | null> {
        const local = await getStorageService().getLocalFilePath(path, '.mp4');

        try {
            return (await probeVideoFile(local.path)).durationSeconds;
        } finally {
            await local.cleanup();
        }
    }

    /** Requests a trim, runs it, and answers the video as it is then. */
    async function trimmed(id: string, base: string, recipe: VideoTrimRecipe) {
        const accepted = await request(id, base, recipe);

        expect(accepted.statusCode).toBe(202);
        await runTrim(JSON.parse(accepted.body).job_id as string);

        return rowOf(id);
    }

    it('answers 202, shows the trim as pending, and keeps the original and its HLS set when it is saved', async () => {
        const original = await uploaded();
        const accepted = await request(original.id, original.hash, trim(2000, 6000));

        expect(accepted.statusCode).toBe(202);

        const { job_id } = JSON.parse(accepted.body) as { job_id: string };
        const pending = await detail(original.id);

        expect(pending).toMatchObject({ is_edited: false, edit_job: { job_id }, video_edit: null });
        expect(trimQueue.added).toHaveLength(1);
        expect(trimQueue.added[0]).toMatchObject({ jobId: job_id, data: { mode: 'edit', start: 2, end: 6, baseFileHash: original.hash } });

        await runTrim(job_id);

        const row = await rowOf(original.id);
        const document = await detail(original.id);

        expect(row).toMatchObject({
            original_file_path: original.row.file_path,
            original_file_hash: original.hash,
            original_duration_seconds: CLIP_SECONDS,
            edit_recipe: trim(2000, 6000),
            thumbnail_paths: null,
            transcode_status: 'pending',
        });
        expect(row.file_hash).not.toBe(original.hash);
        // A copy starts on the keyframe at or before the start, and the keyframes here are a second apart.
        expect(row.duration_seconds).toBeGreaterThan(3.5);
        expect(row.duration_seconds).toBeLessThan(6);
        expect(await stored(original.row.file_path)).toEqual(original.bytes);
        expect(await stored(row.file_path)).not.toBeNull();
        expect(await findTranscodeSet(ctx.world().db, original.hash)).not.toBeNull();
        expect(document).toMatchObject({ is_edited: true, edit: null, edit_job: null, file_hash: row.file_hash });
        expect(document.video_edit).toMatchObject({ recipe: trim(2000, 6000), original_file_hash: original.hash, original_duration_seconds: CLIP_SECONDS });
        expect(document.video_edit?.original_url.startsWith(`/files/${original.row.file_path}?`)).toBe(true);
        expect(document.video_edit?.original_hls_url).toContain(`/${original.hash}/master.m3u8`);
        expect(document.hls_url ?? null).toBeNull();
        expect(queued.thumbnail).toContain(original.id);
    });

    it('cuts a second trim from the original and frees the first rendition with its HLS set', async () => {
        const original = await uploaded();
        const first = await trimmed(original.id, original.hash, trim(2000, 6000));
        const firstSet = await seedHlsSet(first.file_hash);
        const second = await trimmed(original.id, first.file_hash, trim(0, 9000));

        expect(second).toMatchObject({ original_file_path: original.row.file_path, original_file_hash: original.hash, edit_recipe: trim(0, 9000) });
        // Nine seconds can only come from the original: the first rendition holds four.
        expect(second.duration_seconds).toBeGreaterThan(8);
        expect(await stored(first.file_path)).toBeNull();
        expect(await stored(firstSet)).toBeNull();
        expect(await findTranscodeSet(ctx.world().db, first.file_hash)).toBeNull();
        expect(await stored(original.row.file_path)).toEqual(original.bytes);
        expect(await findTranscodeSet(ctx.world().db, original.hash)).not.toBeNull();
    });

    it('keeps the HLS set of the shown cut when the same trim is saved again', async () => {
        const original = await uploaded();
        const first = await trimmed(original.id, original.hash, trim(2000, 6000));
        const firstSet = await seedHlsSet(first.file_hash);
        const again = await trimmed(original.id, first.file_hash, trim(2000, 6000));

        // The cut is the same bytes, so it is the same stored file, and the set it plays from still belongs to it.
        expect(again.file_hash).toBe(first.file_hash);
        expect(await stored(first.file_path)).not.toBeNull();
        expect(await stored(firstSet)).not.toBeNull();
        expect(await findTranscodeSet(ctx.world().db, first.file_hash)).not.toBeNull();
    });

    it('restores the original on revert, frees the rendition, and keeps the capture facts', async () => {
        const original = await uploaded();
        const taken = { taken_at: new Date('2024-05-01T10:00:00Z'), latitude: 60.17, longitude: 24.94, camera_make: 'Pixel' };
        const factsOf = async () =>
            ctx
                .world()
                .db.selectFrom('photo_metadata')
                .select(['taken_at', 'latitude', 'longitude', 'camera_make'])
                .where('document_id', '=', original.id)
                .executeTakeFirstOrThrow();

        await ctx
            .world()
            .db.insertInto('photo_metadata')
            .values({ document_id: original.id, ...taken, country: null, city: null, district: null, place_version: null, taken_at_offset: null })
            .execute();

        const edited = await trimmed(original.id, original.hash, trim(2000, 6000));
        const renditionSet = await seedHlsSet(edited.file_hash);

        expect(await factsOf()).toEqual(taken);
        expect(toCaptureSourcePath(edited)).toBe(original.row.file_path);

        const response = await revert(original.id);

        expect(response.statusCode).toBe(200);

        const row = await rowOf(original.id);

        expect(bodyOf(response)).toMatchObject({ is_edited: false, video_edit: null, edit: null, file_hash: original.hash });
        expect(bodyOf(response).file_url?.startsWith(`/files/${original.row.file_path}?`)).toBe(true);
        expect(row).toMatchObject({
            file_path: original.row.file_path,
            file_hash: original.hash,
            duration_seconds: CLIP_SECONDS,
            original_file_path: null,
            original_duration_seconds: null,
            edit_recipe: null,
            transcode_status: 'pending',
        });
        expect(await factsOf()).toEqual(taken);
        expect(toCaptureSourcePath(row)).toBe(original.row.file_path);
        expect(await stored(edited.file_path)).toBeNull();
        expect(await stored(renditionSet)).toBeNull();
        expect(await stored(original.row.file_path)).toEqual(original.bytes);
        expect(await findTranscodeSet(ctx.world().db, original.hash)).not.toBeNull();
    });

    it('cancels a trim that is waiting when the video is reverted, and the worker then drops its cut', async () => {
        const original = await uploaded();
        const edited = await trimmed(original.id, original.hash, trim(2000, 6000));
        const accepted = await request(original.id, edited.file_hash, trim(0, 9000));
        const { job_id } = JSON.parse(accepted.body) as { job_id: string };

        expect((await detail(original.id)).edit_job).toEqual({ job_id });
        expect((await revert(original.id)).statusCode).toBe(200);
        expect(trimQueue.removed).toContain(job_id);
        expect(await jobsOf(original.id)).toEqual([]);
        expect((await detail(original.id)).edit_job).toBeNull();

        const reverted = await rowOf(original.id);
        const entry = trimQueue.added.find((added) => added.jobId === job_id)!;

        // A trim that was already running when the revert came: it finishes its cut, finds its row gone, and changes nothing.
        expect(await processTrimJob({ id: job_id, data: entry.data as TrimJobData } as Job<TrimJobData>)).toEqual({ skipped: true });
        expect(await rowOf(original.id)).toEqual(reverted);
        expect((await revert(original.id)).statusCode).toBe(200);
        expect(await rowOf(original.id)).toEqual(reverted);
    });

    it('refuses a stale base or a second pending trim with 409 and queues nothing', async () => {
        const original = await uploaded();
        const edited = await trimmed(original.id, original.hash, trim(2000, 6000));

        trimQueue.added.length = 0;

        // The original's hash is what a trimmer holding the old file would still send.
        const stale = await request(original.id, original.hash, trim(0, 3000));
        const unknown = await request(original.id, 'f'.repeat(64), trim(0, 3000));

        expect([stale.statusCode, unknown.statusCode]).toEqual([409, 409]);
        expect(stale.body.toLowerCase()).not.toContain('photo');
        expect(trimQueue.added).toEqual([]);

        const first = await request(original.id, edited.file_hash, trim(0, 3000));
        const second = await request(original.id, edited.file_hash, trim(1000, 3000));

        expect(first.statusCode).toBe(202);
        expect(second.statusCode).toBe(409);
        expect(trimQueue.added).toHaveLength(1);
    });

    it('fails the job as edit_conflict, without retrying or changing anything, when the video changed meanwhile', async () => {
        const original = await uploaded();
        const accepted = await request(original.id, original.hash, trim(2000, 6000));
        const { job_id } = JSON.parse(accepted.body) as { job_id: string };

        await ctx
            .world()
            .db.updateTable('documents')
            .set({ file_hash: 'e'.repeat(64) })
            .where('id', '=', original.id)
            .execute();

        const before = await rowOf(original.id);
        const error = await runTrim(job_id).catch((err: unknown) => err);

        expect(error).toBeInstanceOf(NonRetryableJobError);
        expect(error).toMatchObject({ code: EDIT_CONFLICT_JOB_CODE });
        expect(await rowOf(original.id)).toEqual(before);
        expect(await jobsOf(original.id)).toMatchObject([{ status: 'failed', attempts: 1, result: { code: EDIT_CONFLICT_JOB_CODE } }]);
    });

    it('releases the cut and fails as edit_conflict when the video changes after the swap was checked', async () => {
        const original = await uploaded();
        const { job_id } = JSON.parse((await request(original.id, original.hash, trim(2000, 6000))).body) as { job_id: string };
        const storage = getStorageService();
        const store = storage.processAndStoreFile.bind(storage);
        let cutPath = '';

        // Another change lands while the cut is being stored: after the swap's own check, before its guarded update.
        vi.spyOn(storage, 'processAndStoreFile').mockImplementationOnce(async (...args) => {
            await ctx
                .world()
                .db.updateTable('documents')
                .set({ file_hash: 'e'.repeat(64) })
                .where('id', '=', original.id)
                .execute();

            const processed = await store(...args);

            cutPath = processed.storagePath;

            return processed;
        });

        const before = await rowOf(original.id);
        const error = await runTrim(job_id).catch((err: unknown) => err);

        expect(error).toMatchObject({ code: EDIT_CONFLICT_JOB_CODE });
        expect(cutPath).not.toBe('');
        expect(await stored(cutPath)).toBeNull();
        expect((await rowOf(original.id)).file_hash).toBe('e'.repeat(64));
        expect(await rowOf(original.id)).toMatchObject({ file_path: before.file_path, original_file_path: null, edit_recipe: null });
    });

    it('checks the range against the original: past its end is 400, its very end is fine', async () => {
        const original = await uploaded();
        const rounded = await uploaded(9.9996);
        const past = await request(original.id, original.hash, trim(0, 10001));
        const empty = await putEdit(original.id, { recipe: { ...trim(3000, 3000) }, base_file_hash: original.hash });
        const fraction = await putEdit(original.id, { recipe: { ...trim(0, 3000), end_ms: 2999.5 }, base_file_hash: original.hash });

        expect([past.statusCode, empty.statusCode, fraction.statusCode]).toEqual([400, 400, 400]);
        expect(trimQueue.added).toEqual([]);
        // A phone names its end handle in whole milliseconds, so a length of 9.9996 s accepts 10 000.
        expect((await request(rounded.id, rounded.hash, trim(0, 10000))).statusCode).toBe(202);

        const atEnd = await trimmed(original.id, original.hash, trim(5000, 10000));

        expect(atEnd.duration_seconds).toBeGreaterThan(4.5);

        // A later trim is measured against the original's length, not the rendition's.
        const longer = await request(original.id, atEnd.file_hash, trim(0, 10000));

        expect(longer.statusCode).toBe(202);
    });

    it('answers 415 for a video recipe on a photo and a photo recipe on a video', async () => {
        const clip = await uploaded();
        const photoBytes = await sharp({
            create: { width: 32, height: 32, channels: 3, background: '#808080', noise: { type: 'gaussian', mean: 128, sigma: 40 } },
        })
            .jpeg()
            .toBuffer();
        const upload = await app.inject({
            method: 'POST',
            url: '/upload',
            headers: { ...headers(), 'content-type': 'multipart/form-data; boundary=' + BOUNDARY },
            payload: toMultipart('photo.jpg', photoBytes, 'image/jpeg'),
        });
        const photoId = (JSON.parse(upload.body) as { documents: Array<{ id: string }> }).documents[0]!.id;
        const onPhoto = await request(photoId, sha256(photoBytes), trim(0, 1000));
        const onVideo = await putEdit(clip.id, { recipe: { version: 1, straighten_deg: 2 }, base_file_hash: clip.hash });

        expect([onPhoto.statusCode, onVideo.statusCode]).toEqual([415, 415]);
        expect(trimQueue.added).toEqual([]);
        expect(await jobsOf(clip.id)).toEqual([]);
    });

    it('makes a copy beside the video, cut from the original, and leaves the video as it is', async () => {
        const original = await uploaded();
        const edited = await trimmed(original.id, original.hash, trim(2000, 6000));
        const accepted = await request(original.id, edited.file_hash, trim(0, 9000), true);
        const { job_id } = JSON.parse(accepted.body) as { job_id: string };
        const result = (await runTrim(job_id)) as { newDocumentId: string };
        const copy = await rowOf(result.newDocumentId);

        expect(await rowOf(original.id)).toEqual(edited);
        expect(copy).toMatchObject({ original_file_path: null, edit_recipe: null, folder_id: original.row.folder_id });
        // The copy has not been measured by the thumbnail worker yet, so measure its file.
        expect(await durationOf(copy.file_path)).toBeGreaterThan(8);
        expect(await jobsOf(original.id)).toMatchObject([{ status: 'complete' }, { status: 'complete', result: { newDocumentId: result.newDocumentId } }]);
    });

    it('frees both files and both HLS sets when an edited video is purged, except what another video uses', async () => {
        const original = await uploaded();
        const twin = await uploaded(CLIP_SECONDS, original.bytes);
        const edited = await trimmed(original.id, original.hash, trim(2000, 6000));
        const renditionSet = await seedHlsSet(edited.file_hash);

        await getTrashService().trashDocuments(alice, [original.id]);
        await getTrashService().purge(alice, { documentIds: [original.id] });

        // The twin has the same bytes, so the original file and its set stay for it; the rendition is nobody else's.
        expect(twin.row.file_path).toBe(original.row.file_path);
        expect(await stored(original.row.file_path)).toEqual(original.bytes);
        expect(await findTranscodeSet(ctx.world().db, original.hash)).not.toBeNull();
        expect(await stored(edited.file_path)).toBeNull();
        expect(await stored(renditionSet)).toBeNull();

        const lone = await uploaded();
        const loneEdited = await trimmed(lone.id, lone.hash, trim(2000, 6000));

        await getTrashService().trashDocuments(alice, [lone.id]);
        await getTrashService().purge(alice, { documentIds: [lone.id] });

        expect(await stored(lone.row.file_path)).toBeNull();
        expect(await stored(loneEdited.file_path)).toBeNull();
        expect(await findTranscodeSet(ctx.world().db, lone.hash)).toBeNull();
    });

    it('refuses the web trim that would replace an edited video with 409 before queuing anything', async () => {
        const original = await uploaded();
        const web = (id: string, saveAsCopy: boolean) =>
            app.inject({ method: 'POST', url: `/documents/${id}/trim`, headers: headers(), payload: { start: 0, end: 3, saveAsCopy } });

        expect((await web(original.id, false)).statusCode).toBe(200);
        expect(trimQueue.added).toHaveLength(1);
        trimQueue.added.length = 0;

        const edited = await uploaded();

        await trimmed(edited.id, edited.hash, trim(2000, 6000));
        trimQueue.added.length = 0;

        const replace = await web(edited.id, false);

        expect(replace.statusCode).toBe(409);
        expect(JSON.parse(replace.body)).toMatchObject({ error: VIDEO_EDITED_ERROR_CODE });
        expect(replace.body.toLowerCase()).not.toContain('photo');
        expect(trimQueue.added).toEqual([]);
        expect((await web(edited.id, true)).statusCode).toBe(200);
    });

    it('fails a web replace that was queued before the video was trimmed as an edit_conflict that is not retried', async () => {
        const original = await uploaded();

        await trimmed(original.id, original.hash, trim(2000, 6000));

        // What the web's trim queued while the video was still untrimmed, running now against the trimmed one.
        const legacy = await getJobService().createJob({ userId: alice, jobType: 'video_trim', targetType: 'document', targetId: original.id, priority: 5 });

        trimQueue.added.push({ data: { documentId: original.id, userId: alice, start: 0, end: 3, saveAsCopy: false, mode: 'legacy' }, jobId: legacy.id });

        const error = await runTrim(legacy.id).catch((err: unknown) => err);

        expect(error).toBeInstanceOf(NonRetryableJobError);
        expect(error).toMatchObject({ code: EDIT_CONFLICT_JOB_CODE });
        await expect(
            getUploadService().replaceDocumentFile(original.id, alice, { tempPath: '/x', size: 1, hash: 'a', filename: 'a.mp4', mimetype: 'video/mp4' }),
        ).rejects.toMatchObject({
            statusCode: 409,
            code: VIDEO_EDITED_ERROR_CODE,
        });
    });

    it('does not let a transcode of the original mark the trimmed video complete', async () => {
        const original = await uploaded();
        const edited = await trimmed(original.id, original.hash, trim(2000, 6000));
        const { db } = ctx.world();

        await setTranscodeStatus(db, original.id, 'complete', original.hash);
        expect((await rowOf(original.id)).transcode_status).toBe('pending');
        await setTranscodeStatus(db, original.id, 'complete', edited.file_hash);
        expect((await rowOf(original.id)).transcode_status).toBe('complete');
        // A transcode that gave up, for a file no longer shown, does not undo that.
        await setTranscodeStatus(db, original.id, 'failed');
        expect((await rowOf(original.id)).transcode_status).toBe('complete');
    });

    it('reads the capture time of an edited video from the original, never from the rendition', async () => {
        const original = await uploaded(CLIP_SECONDS, makeClip('2020-03-04T05:06:07Z'));
        const edited = await trimmed(original.id, original.hash, trim(2000, 6000));
        const creationTime = async () =>
            (await ctx.world().db.selectFrom('video_metadata').select('creation_time').where('document_id', '=', original.id).executeTakeFirst())
                ?.creation_time ?? null;

        const probeVideo = async (path: string) => {
            const local = await getStorageService().getLocalFilePath(path, '.mp4');

            try {
                return await probeVideoFile(local.path);
            } finally {
                await local.cleanup();
            }
        };

        const readFacts = () => readDocumentMedia({ db: ctx.world().db, readFile: async () => Buffer.alloc(0), probeVideo }, original.id);

        // The rendition now says it was filmed in 2031: a read that looked at it would store that.
        writeFileSync(join(storageRoot, edited.file_path), withCreationTime(original.bytes, '2031-01-01T00:00:00Z'));
        await readFacts();
        expect(await creationTime()).toEqual(new Date('2020-03-04T05:06:07Z'));

        await revert(original.id);
        await readFacts();
        expect(await creationTime()).toEqual(new Date('2020-03-04T05:06:07Z'));
    });

    it('serves a filmstrip of the original, whatever is shown', async () => {
        const original = await uploaded();
        const edited = await trimmed(original.id, original.hash, trim(5000, 10000));
        const strip = (query: string, id = original.id) => app.inject({ method: 'GET', url: `/documents/${id}/filmstrip?${query}`, headers: headers() });
        const response = await strip(`count=2&v=${original.hash.slice(0, 16)}`);

        expect(response.statusCode).toBe(200);
        expect(response.headers['content-type']).toBe('image/jpeg');
        expect(response.headers['cache-control']).toBe('private, max-age=31536000, immutable');

        const { data, info } = await sharp(response.rawPayload).raw().toBuffer({ resolveWithObject: true });
        const pixel = (x: number) => [...data.subarray((48 * info.width + x) * info.channels, (48 * info.width + x) * info.channels + 3)];

        expect([info.width, info.height]).toEqual([320, 96]);
        // The trim is all blue; the first frame of the strip, from the original's red half, shows the original.
        expect(pixel(80)[0]).toBeGreaterThan(pixel(80)[2]!);
        expect(pixel(240)[2]).toBeGreaterThan(pixel(240)[0]!);
        expect((await strip(`count=2&v=${edited.file_hash.slice(0, 16)}`)).statusCode).toBe(404);
        expect((await strip('count=2&v=')).statusCode).toBe(400);

        const plain = await strip('count=2');
        const etag = plain.headers['etag'] as string;

        expect(plain.headers['cache-control']).toBe('no-cache');
        expect(etag).toBeTruthy();
        expect(
            (await app.inject({ method: 'GET', url: `/documents/${original.id}/filmstrip?count=2`, headers: { ...headers(), 'if-none-match': etag } }))
                .statusCode,
        ).toBe(304);
        expect(
            (await app.inject({ method: 'GET', url: `/documents/${original.id}/filmstrip?count=3`, headers: { ...headers(), 'if-none-match': etag } }))
                .statusCode,
        ).toBe(200);
        expect((await strip('count=99')).statusCode).toBe(400);
        expect((await app.inject({ method: 'GET', url: `/documents/${original.id}/filmstrip?count=2` })).statusCode).toBe(401);
    });
});

/** Removes the throwaway storage the test wrote to. */
async function rm(path: string): Promise<void> {
    await (await import('node:fs/promises')).rm(path, { recursive: true, force: true });
}
