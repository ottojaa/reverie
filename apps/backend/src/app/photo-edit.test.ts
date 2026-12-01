import sensible from '@fastify/sensible';
import { PHOTO_EDITED_ERROR_CODE, type Document } from '@reverie/shared';
import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { createHash } from 'node:crypto';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../db/kysely', async () => ({ db: (await import('../testing/db-proxy.js')).dbProxy.db }));
vi.mock('../config/env', async () => ({ env: (await import('../testing/upload-env.js')).testEnv }));
vi.mock('../queues/ocr.queue', async () => (await import('../testing/upload-env.js')).ocrQueueStub);
vi.mock('../queues/thumbnail.queue', async () => (await import('../testing/upload-env.js')).thumbnailQueueStub);
vi.mock('../ocr/tesseract.client', () => ({
    recognizeText: async () => ({ text: '', confidence: 0, engine: 'tesseract/test' }),
    terminateWorker: async () => {},
}));

import type { Document as DbDocument } from '../db/schema';
import { readDocumentMedia } from '../media/media-read';
import { processDocument } from '../ocr';
import { checkContent } from '../services/content-check';
import { getStorageService } from '../services/storage.service';
import { getTrashService } from '../services/trash.service';
import { deleteUser } from '../services/user.service';
import { buildExifJpeg } from '../testing/exif-fixture';
import { seedUser } from '../testing/seed.js';
import { describeDb, useWorld } from '../testing/tool-world.js';
import { queued, storageRoot } from '../testing/upload-env.js';
import authPlugin from './plugins/auth.js';
import errorHandler from './plugins/error-handler.js';
import multipartPlugin from './plugins/multipart.js';
import documentsRoute from './routes/documents.route.js';
import photoEditRoute from './routes/photo-edit.route.js';
import uploadRoute from './routes/upload.route.js';

const BOUNDARY = 'photo-edit-test-boundary';
const FULL_CROP_RECIPE = { version: 1, crop: { x: 0.1, y: 0.1, width: 0.8, height: 0.8 }, adjust: { exposure: 20 }, filter: { id: 'film', strength: 0.5 } };

const sha256 = (bytes: Buffer): string => createHash('sha256').update(bytes).digest('hex');

/** A JPEG nothing else in the run shares: gaussian noise, so every call hashes differently. */
function photo(width = 64, height = 48): Promise<Buffer> {
    return sharp({ create: { width, height, channels: 3, background: '#808080', noise: { type: 'gaussian', mean: 128, sigma: 40 } } })
        .jpeg()
        .toBuffer();
}

interface Part {
    name: string;
    value: string | Buffer;
    filename?: string;
    contentType?: string;
}

function toMultipart(parts: Part[]): Buffer {
    const chunks = parts.flatMap((part) => [
        Buffer.from(
            `--${BOUNDARY}\r\nContent-Disposition: form-data; name="${part.name}"` +
                (part.filename ? `; filename="${part.filename}"\r\nContent-Type: ${part.contentType ?? 'application/octet-stream'}` : '') +
                '\r\n\r\n',
        ),
        Buffer.isBuffer(part.value) ? part.value : Buffer.from(part.value),
        Buffer.from('\r\n'),
    ]);

    return Buffer.concat([...chunks, Buffer.from(`--${BOUNDARY}--\r\n`)]);
}

/** What is stored at a path, or null when nothing is. */
async function stored(path: string): Promise<Buffer | null> {
    return getStorageService()
        .readFile(path)
        .catch(() => null);
}

describeDb('editing a photo keeps its original', () => {
    const ctx = useWorld();
    let app: FastifyInstance;
    let alice: string;
    let admin: string;

    beforeAll(async () => {
        app = Fastify();
        app.setValidatorCompiler(validatorCompiler);
        app.setSerializerCompiler(serializerCompiler);
        for (const plugin of [sensible, authPlugin, errorHandler, multipartPlugin, uploadRoute, documentsRoute, photoEditRoute]) await app.register(plugin);
        await app.ready();

        const { db } = ctx.world();

        alice = ctx.world().alice;
        admin = await seedUser(db, 'admin-caller');
        await db.updateTable('users').set({ storage_quota_bytes: 1_000_000_000, storage_path: 'users/alice' }).where('id', '=', alice).execute();
    }, 60_000);
    afterAll(async () => {
        await app?.close();
        await rm(storageRoot, { recursive: true, force: true });
    });
    beforeEach(() => {
        queued.ocr.length = 0;
        queued.thumbnail.length = 0;
    });

    const headers = (userId = alice) => ({ authorization: 'Bearer ' + app.jwt.sign({ sub: userId, email: 'x@example.test' } as never) });

    async function upload(bytes: Buffer, name = 'photo.jpg', userId = alice): Promise<string> {
        const response = await app.inject({
            method: 'POST',
            url: '/upload',
            headers: { ...headers(userId), 'content-type': 'multipart/form-data; boundary=' + BOUNDARY },
            payload: toMultipart([{ name: 'files', value: bytes, filename: name, contentType: 'image/jpeg' }]),
        });

        expect(response.statusCode).toBe(200);

        return (JSON.parse(response.body) as { documents: Array<{ id: string }> }).documents[0]!.id;
    }

    async function putEdit(id: string, rendition: Buffer, baseFileHash: string, extra: Partial<Record<'recipe' | 'contentType' | 'filename', string>> = {}) {
        return app.inject({
            method: 'PUT',
            url: `/documents/${id}/edit`,
            headers: { ...headers(), 'content-type': 'multipart/form-data; boundary=' + BOUNDARY },
            // The file comes first on purpose: the fields may arrive in any order.
            payload: toMultipart([
                { name: 'file', value: rendition, filename: extra.filename ?? 'edited.jpg', contentType: extra.contentType ?? 'image/jpeg' },
                { name: 'recipe', value: extra.recipe ?? JSON.stringify(FULL_CROP_RECIPE) },
                { name: 'base_file_hash', value: baseFileHash },
            ]),
        });
    }

    const revert = (id: string) => app.inject({ method: 'DELETE', url: `/documents/${id}/edit`, headers: headers() });
    const rowOf = (id: string) => ctx.world().db.selectFrom('documents').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
    const bodyOf = (response: { body: string }) => JSON.parse(response.body) as Document;

    /** An uploaded photo, with the bytes it was uploaded as. */
    async function uploaded(name = 'photo.jpg') {
        const bytes = await photo();
        const id = await upload(bytes, name);

        return { id, bytes, hash: sha256(bytes), row: await rowOf(id) };
    }

    it('keeps the original on the first save and offers it through edit.original_url', async () => {
        const original = await uploaded();
        const rendition = await photo(32, 24);

        const response = await putEdit(original.id, rendition, original.hash);

        expect(response.statusCode).toBe(200);

        const document = bodyOf(response);
        const row = await rowOf(original.id);

        expect(document.is_edited).toBe(true);
        expect(document.file_hash).toBe(sha256(rendition));
        expect([document.width, document.height, Number(document.size_bytes)]).toEqual([32, 24, rendition.length]);
        expect(document.edit).toMatchObject({
            original_file_hash: original.hash,
            original_mime_type: 'image/jpeg',
            original_width: 64,
            original_height: 48,
            recipe: { version: 1, straighten_deg: 0, quarter_turns: 0, filter: { id: 'film', strength: 0.5 } },
        });
        expect(document.edit?.original_url.startsWith(`/files/${original.row.file_path}?`)).toBe(true);
        expect(document.file_url?.startsWith(`/files/${row.file_path}?`)).toBe(true);
        expect(row.file_path).not.toBe(original.row.file_path);
        expect(row.original_file_path).toBe(original.row.file_path);
        expect(await stored(original.row.file_path)).toEqual(original.bytes);
        expect(await stored(row.file_path)).toEqual(rendition);
        expect(queued.ocr).toContain(original.id);
        expect(queued.thumbnail).toContain(original.id);

        const loaded = await app.inject({ method: 'GET', url: `/documents/${original.id}`, headers: headers() });

        expect(bodyOf(loaded).edit?.original_file_hash).toBe(original.hash);
        expect(bodyOf(loaded).edit?.edited_at).toBe(document.edit?.edited_at);
    });

    it('frees the first rendition on a second save and keeps the original', async () => {
        const original = await uploaded();
        const first = await photo(32, 24);
        const second = await photo(40, 30);

        await putEdit(original.id, first, original.hash);

        const afterFirst = await rowOf(original.id);
        const response = await putEdit(original.id, second, sha256(first), { recipe: JSON.stringify({ version: 1, straighten_deg: 3 }) });

        expect(response.statusCode).toBe(200);

        const row = await rowOf(original.id);

        expect(row.file_hash).toBe(sha256(second));
        expect(row.original_file_hash).toBe(original.hash);
        expect(row.original_file_path).toBe(original.row.file_path);
        expect(bodyOf(response).edit?.recipe.straighten_deg).toBe(3);
        expect(await stored(afterFirst.file_path)).toBeNull();
        expect(await stored(row.file_path)).toEqual(second);
        expect(await stored(original.row.file_path)).toEqual(original.bytes);
    });

    it('restores the original on revert and frees the rendition', async () => {
        const original = await uploaded();
        const rendition = await photo(32, 24);

        await putEdit(original.id, rendition, original.hash);

        const edited = await rowOf(original.id);

        queued.ocr.length = 0;
        queued.thumbnail.length = 0;

        const response = await revert(original.id);

        expect(response.statusCode).toBe(200);

        const document = bodyOf(response);
        const row = await rowOf(original.id);

        expect(document).toMatchObject({ is_edited: false, file_hash: original.hash, width: 64, height: 48, mime_type: 'image/jpeg' });
        expect(document.edit ?? null).toBeNull();
        expect(document.file_url?.startsWith(`/files/${original.row.file_path}?`)).toBe(true);
        expect(Number(document.size_bytes)).toBe(original.bytes.length);
        expect(row).toMatchObject({
            file_path: original.row.file_path,
            original_file_path: null,
            original_file_hash: null,
            edit_recipe: null,
            edited_at: null,
            thumbnail_paths: null,
        });
        expect(await stored(edited.file_path)).toBeNull();
        expect(await stored(original.row.file_path)).toEqual(original.bytes);
        expect(queued.ocr).toEqual([original.id]);
        expect(queued.thumbnail).toEqual([original.id]);
    });

    it('answers a revert of an unedited photo with the photo as it is', async () => {
        const original = await uploaded();
        const before = await rowOf(original.id);
        const response = await revert(original.id);

        expect(response.statusCode).toBe(200);
        expect(bodyOf(response)).toMatchObject({ id: original.id, is_edited: false, edit: null, file_hash: original.hash });
        expect(await rowOf(original.id)).toEqual(before);
    });

    it('refuses a save made from a stale file with 409 and changes nothing', async () => {
        const original = await uploaded();
        const rendition = await photo(32, 24);

        await putEdit(original.id, rendition, original.hash);

        const before = await rowOf(original.id);
        const next = await photo(20, 20);
        // The shown file's hash is the base; the original's hash is the one a stale editor would still hold.
        const stale = await putEdit(original.id, next, original.hash);
        const unknown = await putEdit(original.id, next, 'f'.repeat(64));

        expect(stale.statusCode).toBe(409);
        expect(unknown.statusCode).toBe(409);
        expect(await rowOf(original.id)).toEqual(before);
        expect(await stored(await pathOfHash(next))).toBeNull();
        expect(await stored(before.file_path)).toEqual(rendition);
    });

    /** Where the storage puts a .jpg of these bytes for alice: content-addressed under her folder. */
    async function pathOfHash(bytes: Buffer): Promise<string> {
        const hash = sha256(bytes);

        return `users/alice/${hash.slice(0, 2)}/${hash.slice(2, 4)}/${hash}.jpg`;
    }

    it('refuses what is not an image with 4xx', async () => {
        const original = await uploaded();
        const before = await rowOf(original.id);
        const notImage = await putEdit(original.id, Buffer.from('%PDF-1.4 not a photo'), original.hash, { filename: 'x.pdf', contentType: 'application/pdf' });
        const badRecipe = await putEdit(original.id, await photo(), original.hash, { recipe: JSON.stringify({ version: 1, quarter_turns: 9 }) });
        const notJson = await putEdit(original.id, await photo(), original.hash, { recipe: 'not json' });

        expect(notImage.statusCode).toBe(415);
        expect(badRecipe.statusCode).toBe(400);
        expect(notJson.statusCode).toBe(400);
        expect(await rowOf(original.id)).toEqual(before);

        const textDoc = await ctx
            .world()
            .db.updateTable('documents')
            .set({ mime_type: 'application/pdf' })
            .where('id', '=', original.id)
            .returning('file_hash')
            .executeTakeFirstOrThrow();
        const onPdf = await putEdit(original.id, await photo(), textDoc.file_hash);

        expect(onPdf.statusCode).toBe(415);
    });

    it('frees both files when an edited document is purged', async () => {
        const original = await uploaded();

        await putEdit(original.id, await photo(32, 24), original.hash);

        const row = await rowOf(original.id);

        await getTrashService().trashDocuments(alice, [original.id]);
        await getTrashService().purge(alice, { documentIds: [original.id] });

        expect(await stored(row.file_path)).toBeNull();
        expect(await stored(row.original_file_path!)).toBeNull();
    });

    it('never deletes a file another document still uses', async () => {
        const bytes = await photo();
        const rendition = await photo(32, 24);
        // B shares A's original, C shares the rendition A will be given.
        const a = await upload(bytes, 'a.jpg');
        const b = await upload(bytes, 'b.jpg');
        const c = await upload(rendition, 'c.jpg');
        const originalPath = (await rowOf(a)).file_path;
        const renditionPath = (await rowOf(c)).file_path;

        const trashed = async () => {
            await getTrashService().trashDocuments(alice, [a]);
            await getTrashService().purge(alice, { documentIds: [a] });
        };

        const survives = async () => {
            expect(await stored(originalPath)).toEqual(bytes);
            expect(await stored(renditionPath)).toEqual(rendition);
        };

        await putEdit(a, rendition, sha256(bytes));
        await survives();
        await putEdit(a, await photo(10, 10), sha256(rendition));
        await survives();
        await putEdit(a, rendition, (await rowOf(a)).file_hash);
        await survives();
        // A save from a stale base is refused, and the rendering it carried (C's file) is left alone.
        expect((await putEdit(a, rendition, sha256(bytes))).statusCode).toBe(409);
        await survives();
        await revert(a);
        await survives();
        await putEdit(a, rendition, sha256(bytes));
        await trashed();
        await survives();
        expect((await rowOf(b)).file_path).toBe(originalPath);
        expect((await rowOf(c)).file_path).toBe(renditionPath);
    });

    it('keeps a file that is both the original and the shown file', async () => {
        const original = await uploaded();

        // A rendering that came out byte for byte as the original.
        await putEdit(original.id, original.bytes, original.hash);

        const same = await rowOf(original.id);

        expect(same.file_path).toBe(same.original_file_path);

        const other = await photo(32, 24);

        await putEdit(original.id, other, original.hash);
        expect(await stored(original.row.file_path)).toEqual(original.bytes);

        await revert(original.id);
        expect(await stored(original.row.file_path)).toEqual(original.bytes);
    });

    it('frees the originals of an account that is deleted, each file once', async () => {
        const owner = await seedUser(ctx.world().db, 'leaving');

        await ctx.world().db.updateTable('users').set({ storage_quota_bytes: 1_000_000_000, storage_path: 'users/leaving' }).where('id', '=', owner).execute();

        const bytes = await photo();
        const rendition = await photo(32, 24);
        const first = await upload(bytes, 'one.jpg', owner);
        const second = await upload(bytes, 'two.jpg', owner);
        const asOwner = (id: string, file: Buffer, base: string) =>
            app.inject({
                method: 'PUT',
                url: `/documents/${id}/edit`,
                headers: { ...headers(owner), 'content-type': 'multipart/form-data; boundary=' + BOUNDARY },
                payload: toMultipart([
                    { name: 'recipe', value: JSON.stringify(FULL_CROP_RECIPE) },
                    { name: 'base_file_hash', value: base },
                    { name: 'file', value: file, filename: 'e.jpg', contentType: 'image/jpeg' },
                ]),
            });

        expect((await asOwner(first, rendition, sha256(bytes))).statusCode).toBe(200);
        expect((await asOwner(second, rendition, sha256(bytes))).statusCode).toBe(200);

        const rows = await ctx.world().db.selectFrom('documents').select(['file_path', 'original_file_path']).where('user_id', '=', owner).execute();
        const paths = [...new Set(rows.flatMap((row) => [row.file_path, row.original_file_path!]))];
        const deleteFile = vi.spyOn(getStorageService(), 'deleteFile');

        await deleteUser({ targetUserId: owner, callerUserId: admin });

        const filePathCalls = deleteFile.mock.calls.map(([path]) => path).filter((path) => paths.includes(path));

        deleteFile.mockRestore();

        expect(paths).toHaveLength(2);
        expect([...filePathCalls].sort()).toEqual([...paths].sort());

        for (const path of paths) expect(await stored(path)).toBeNull();
    });

    it('finds an edited document by the hash of its original, and by the hash it shows', async () => {
        const original = await uploaded('findme.jpg');
        const rendition = await photo(32, 24);

        await putEdit(original.id, rendition, original.hash);

        const results = await checkContent(alice, {
            top_level: true,
            files: [
                { name: 'IMG_0001.jpg', sha256: original.hash },
                { name: 'IMG_0002.jpg', sha256: sha256(rendition) },
                { name: 'IMG_0003.jpg', sha256: sha256(Buffer.from('nothing')) },
            ],
        });

        expect(results.map((result) => result.content)).toEqual([
            { where: 'folder', folder_path: null, filename: 'findme.jpg' },
            { where: 'folder', folder_path: null, filename: 'findme.jpg' },
            null,
        ]);
    });

    it('refuses to replace the file of an edited photo with 409, and still replaces an unedited one', async () => {
        const original = await uploaded();
        const patch = (id: string, bytes: Buffer) =>
            app.inject({
                method: 'PATCH',
                url: `/documents/${id}/file`,
                headers: { ...headers(), 'content-type': 'multipart/form-data; boundary=' + BOUNDARY },
                payload: toMultipart([{ name: 'file', value: bytes, filename: 'x.jpg', contentType: 'image/jpeg' }]),
            });

        await putEdit(original.id, await photo(32, 24), original.hash);

        const before = await rowOf(original.id);
        const replacement = await photo();
        const refused = await patch(original.id, replacement);

        expect(refused.statusCode).toBe(409);
        expect(JSON.parse(refused.body)).toMatchObject({ error: PHOTO_EDITED_ERROR_CODE });
        expect(await rowOf(original.id)).toEqual(before);
        expect(await stored(await pathOfHash(replacement))).toBeNull();

        const plain = await uploaded();
        const replaced = await patch(plain.id, replacement);

        expect(replaced.statusCode).toBe(200);
        expect(bodyOf(replaced).file_hash).toBe(sha256(replacement));
    });

    it('never loses the original when a replace and an edit of the same photo run together', async () => {
        const original = await uploaded();
        const rendition = await photo(32, 24);
        const replacement = await photo();
        const replace = app.inject({
            method: 'PATCH',
            url: `/documents/${original.id}/file`,
            headers: { ...headers(), 'content-type': 'multipart/form-data; boundary=' + BOUNDARY },
            payload: toMultipart([{ name: 'file', value: replacement, filename: 'x.jpg', contentType: 'image/jpeg' }]),
        });
        const edit = putEdit(original.id, rendition, original.hash);
        const statuses = (await Promise.all([replace, edit])).map((response) => response.statusCode);
        const row = await rowOf(original.id);

        // Whichever came first, the files the row points at are all there, and one of the two was refused.
        expect(statuses.filter((status) => status === 409)).toHaveLength(1);
        expect(await stored(row.file_path)).not.toBeNull();

        if (row.original_file_path) expect(await stored(row.original_file_path)).toEqual(original.bytes);
    });

    it('answers a save that carries a second file instead of hanging on it', async () => {
        const original = await uploaded();
        const rendition = await photo(32, 24);
        const response = await app.inject({
            method: 'PUT',
            url: `/documents/${original.id}/edit`,
            headers: { ...headers(), 'content-type': 'multipart/form-data; boundary=' + BOUNDARY },
            payload: toMultipart([
                { name: 'file', value: rendition, filename: 'edited.jpg', contentType: 'image/jpeg' },
                { name: 'extra', value: await photo(), filename: 'extra.jpg', contentType: 'image/jpeg' },
                { name: 'recipe', value: JSON.stringify(FULL_CROP_RECIPE) },
                { name: 'base_file_hash', value: original.hash },
            ]),
        });

        expect(response.statusCode).toBe(200);
        expect(bodyOf(response).file_hash).toBe(sha256(rendition));
    });

    it('serves a thumbnail only for the version the client names', async () => {
        const original = await uploaded();
        const rendition = await photo(32, 24);

        await putEdit(original.id, rendition, original.hash);

        const thumbnailPath = `thumbnails/${original.id}/sm.webp`;
        const absolute = join(storageRoot, thumbnailPath);

        await mkdir(dirname(absolute), { recursive: true });
        await writeFile(
            absolute,
            await sharp({ create: { width: 8, height: 8, channels: 3, background: '#336699' } })
                .webp()
                .toBuffer(),
        );
        await ctx
            .world()
            .db.updateTable('documents')
            .set({ thumbnail_paths: { sm: thumbnailPath, md: thumbnailPath, lg: thumbnailPath } })
            .where('id', '=', original.id)
            .execute();

        const get = (query: string) => app.inject({ method: 'GET', url: `/documents/${original.id}/thumbnail/sm${query}`, headers: headers() });
        const shown = sha256(rendition);

        expect((await get('')).statusCode).toBe(200);
        expect((await get(`?v=${shown.slice(0, 8)}`)).statusCode).toBe(200);
        expect((await get(`?v=${shown}`)).statusCode).toBe(200);
        expect((await get(`?v=${original.hash.slice(0, 8)}`)).statusCode).toBe(404);
        // Not a hash prefix at all: refused, never matched against every file ('' is a prefix of everything).
        expect((await get('?v=')).statusCode).toBe(400);
        expect((await get('?v=zzzz')).statusCode).toBe(400);
    });

    it('leaves photo_metadata as it was through a save and a revert', async () => {
        const original = await uploaded();
        const { db } = ctx.world();

        await db
            .insertInto('photo_metadata')
            .values({ document_id: original.id, camera_make: 'Canon', camera_model: 'EOS', city: 'Helsinki', country: 'FI', latitude: 60.17, longitude: 24.94 })
            .execute();

        const read = () => db.selectFrom('photo_metadata').selectAll().where('document_id', '=', original.id).executeTakeFirstOrThrow();
        const before = await read();

        await putEdit(original.id, await photo(32, 24), original.hash);
        expect(await read()).toEqual(before);

        await revert(original.id);
        expect(await read()).toEqual(before);
    });

    it('reads EXIF from the original only: never from the rendition, again after a revert', async () => {
        const exifPhoto = await buildExifJpeg({ make: 'Canon', model: 'EOS R5', dateTimeOriginal: '2024:06:01 12:00:00' });
        const id = await upload(exifPhoto, 'camera.jpg');
        const rendition = await photo(32, 24);

        expect((await processDocument(id, { forceReprocess: true })).exifMetadata?.cameraMake).toBe('Canon');

        await putEdit(id, rendition, sha256(exifPhoto));

        // The rendition has no EXIF, but even one that did must not be read: the row decides.
        expect((await processDocument(id, { forceReprocess: true })).exifMetadata).toBeUndefined();

        await revert(id);

        expect((await processDocument(id, { forceReprocess: true })).exifMetadata?.cameraMake).toBe('Canon');
    });

    it('reads an edited photo’s EXIF for the media backfill from the original file', async () => {
        const original = await uploaded();

        await putEdit(original.id, await photo(32, 24), original.hash);

        const row = (await rowOf(original.id)) as DbDocument;
        const readFile = vi.fn(async () => await photo());

        await readDocumentMedia({ db: ctx.world().db, readFile, probeVideo: vi.fn() }, original.id);

        expect(readFile).toHaveBeenCalledWith(row.original_file_path);
    });
});
