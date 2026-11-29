import type { Kysely } from 'kysely';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createFakeFfmpeg, createFakeStorage, type FakeStorage } from '../testing/fake-transcode';
import { seedDocument, seedUser } from '../testing/seed';
import { createTestDatabase, type TestDatabase } from '../testing/test-database';
import { describeDb } from '../testing/tool-world';
import { parseFfprobe } from '../media/video-probe';
import { runTranscodeBackfillPage } from '../transcode/backfill';
import { queueTranscode } from '../transcode/queue-transcode';
import { findTranscodeSet, insertTranscodeSet, toMasterPath } from '../transcode/repository';
import { transcodeDocument, type TranscodeDeps } from '../transcode/service';
import { down, up } from './migrations/032_redo_nvenc_sets';
import type { JobStatus } from './schema';

describeDb('migration 032 (redo the NVENC sets)', () => {
    let database: TestDatabase;
    let userId: string;
    let storage: FakeStorage;
    let ffmpeg: ReturnType<typeof createFakeFfmpeg>;
    let deps: TranscodeDeps;
    // Migrations are written against an untyped Kysely.
    const untyped = () => database.db as unknown as Kysely<unknown>;

    beforeAll(async () => {
        database = await createTestDatabase();
        userId = await seedUser(database.db, 'owner');
    }, 60_000);
    afterAll(async () => {
        await database?.close();
    });
    beforeEach(async () => {
        await database.db.deleteFrom('transcode_sets').execute();
        await database.db.deleteFrom('processing_jobs').execute();
        await database.db.deleteFrom('documents').execute();
        storage = createFakeStorage();
        ffmpeg = createFakeFfmpeg();
        deps = {
            db: database.db,
            storage,
            capabilities: async () => ({ nvenc: true, zscale: true }),
            runFfmpeg: ffmpeg.run,
            probe: async () => parseFfprobe({}),
            probeStarts: async () => ({}),
        };
    });

    /** A video whose transcode already ran, with the finished job row that leaves behind. */
    async function seedVideo(hash: string, status: JobStatus = 'complete', deleted = false): Promise<string> {
        const id = await seedDocument(database.db, {
            userId,
            name: crypto.randomUUID() + '.mov',
            mime: 'video/quicktime',
            hash,
            deleted,
            transcodeStatus: status,
        });

        await database.db
            .insertInto('video_metadata')
            .values({ document_id: id, width: 1920, height: 1080, rotation: 0, frame_rate: 30, audio_codec: 'aac', is_hdr: false })
            .execute();
        await database.db
            .insertInto('processing_jobs')
            .values({ user_id: userId, job_type: 'transcode', target_type: 'document', target_id: id, status: 'complete' })
            .execute();

        return id;
    }

    async function seedSet(hash: string, encoder: 'nvenc' | 'cpu'): Promise<void> {
        const files = [`transcode/${hash}/v1080/seg_00099.m4s`, toMasterPath(hash)];

        for (const path of files) storage.files.set(path, Buffer.from('old'));

        await insertTranscodeSet(database.db, hash, { files, rungs: [], encoder, toneMap: null, totalBytes: 6 });
    }

    const statusOf = async (id: string) =>
        (await database.db.selectFrom('documents').select('transcode_status').where('id', '=', id).executeTakeFirstOrThrow()).transcode_status;

    /** One document and its stored set per encoder; the NVENC content is also uploaded twice more (one of them in the trash). */
    async function seedLibrary() {
        const nvenc = await seedVideo('hash-nvenc');
        const copy = await seedVideo('hash-nvenc');
        const trashed = await seedVideo('hash-nvenc', 'complete', true);
        const cpu = await seedVideo('hash-cpu');
        const failed = await seedVideo('hash-other', 'failed');

        await seedSet('hash-nvenc', 'nvenc');
        await seedSet('hash-cpu', 'cpu');

        return { nvenc, copy, trashed, cpu, failed };
    }

    it('puts the documents of an NVENC set back to pending and leaves CPU sets alone', async () => {
        const ids = await seedLibrary();

        await up(untyped());

        expect(await Promise.all([ids.nvenc, ids.copy, ids.trashed].map(statusOf))).toEqual(['pending', 'pending', 'pending']);
        expect(await Promise.all([ids.cpu, ids.failed].map(statusOf))).toEqual(['complete', 'failed']);
        expect(await findTranscodeSet(database.db, 'hash-nvenc')).toMatchObject({ encoder: 'nvenc-stale', totalBytes: 6 });
        expect(await findTranscodeSet(database.db, 'hash-cpu')).toMatchObject({ encoder: 'cpu' });
    });

    it('has the backfill queue them, encodes the content once more, and keeps the old files listed for a purge', async () => {
        const ids = await seedLibrary();
        const queued: string[] = [];

        await up(untyped());
        await runTranscodeBackfillPage(
            {
                db: database.db,
                isBusy: async () => false,
                enqueue: (id, owner) => queueTranscode(database.db, id, owner, 10, async (data) => void queued.push(data.documentId)),
                batchSize: 10,
            },
            null,
        );

        expect([...queued].sort()).toEqual([ids.nvenc, ids.copy].sort());

        const results = [];

        for (const id of queued) results.push(await transcodeDocument(deps, id, async () => {}));

        expect(ffmpeg.runs).toHaveLength(1);
        expect(results).toMatchObject([{ encoder: 'nvenc', shared: false }, { shared: true }]);
        expect(await Promise.all(queued.map(statusOf))).toEqual(['complete', 'complete']);

        const set = await findTranscodeSet(database.db, 'hash-nvenc');

        expect(set?.encoder).toBe('nvenc');
        expect(set?.files).toContain('transcode/hash-nvenc/v1080/seg_00099.m4s');
        expect(storage.files.get(toMasterPath('hash-nvenc'))?.toString()).not.toBe('old');
    });

    it('reverses: sets not made again show as before, and one made since is kept', async () => {
        const ids = await seedLibrary();

        await seedSet('hash-redone', 'nvenc');

        const redone = await seedVideo('hash-redone');

        await up(untyped());
        await transcodeDocument(deps, redone, async () => {});
        await down(untyped());

        expect(await Promise.all([ids.nvenc, ids.copy, ids.trashed, ids.cpu, ids.failed].map(statusOf))).toEqual([
            'complete',
            'complete',
            'complete',
            'complete',
            'failed',
        ]);
        expect(await findTranscodeSet(database.db, 'hash-nvenc')).toMatchObject({ encoder: 'nvenc' });
        expect(await findTranscodeSet(database.db, 'hash-redone')).toMatchObject({ encoder: 'nvenc' });
        expect(await statusOf(redone)).toBe('complete');
    });
});
