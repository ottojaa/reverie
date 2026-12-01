import { rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, expect, it, vi } from 'vitest';

vi.mock('../db/kysely', async () => ({ db: (await import('../testing/db-proxy.js')).dbProxy.db }));
vi.mock('../config/env', async () => ({ env: (await import('../testing/upload-env.js')).testEnv }));
vi.mock('../queues/ocr.queue', async () => (await import('../testing/upload-env.js')).ocrQueueStub);
vi.mock('../queues/thumbnail.queue', async () => (await import('../testing/upload-env.js')).thumbnailQueueStub);

import { fillMissingPhotoColumns } from '../media/photo-metadata.repository';
import { seedDocument } from '../testing/seed';
import { describeDb, useWorld } from '../testing/tool-world';
import { storageRoot } from '../testing/upload-env';
import { getUploadService } from './upload.service';

const OULUNKYLA = { district: 'Oulunkylä', city: 'Helsinki', country: 'Finland', place_version: 'v2' };

/** Every writer of a photo's place writes its columns together. */
describeDb('writing the place of a photo', () => {
    const ctx = useWorld();

    afterAll(async () => {
        await rm(storageRoot, { recursive: true, force: true });
    });

    const placeOf = (id: string) =>
        ctx
            .world()
            .db.selectFrom('photo_metadata')
            .select(['district', 'city', 'country', 'place_version', 'place'])
            .where('document_id', '=', id)
            .executeTakeFirstOrThrow();

    const seedPhoto = (photo: { city?: string; country?: string; district?: string }) =>
        seedDocument(ctx.world().db, { userId: ctx.world().alice, name: crypto.randomUUID() + '.jpg', mime: 'image/jpeg', photo });

    it('copies all four place columns, and when the position was fixed, to a saved copy', async () => {
        const { db, alice } = ctx.world();
        const source = await seedPhoto(OULUNKYLA);
        const gpsAt = new Date('2026-11-27T15:23:34Z');

        await db.updateTable('photo_metadata').set({ place_version: 'v2', gps_at: gpsAt }).where('document_id', '=', source).execute();
        await db.updateTable('users').set({ storage_quota_bytes: 100_000_000, storage_path: 'users/alice' }).where('id', '=', alice).execute();

        const tempPath = join(storageRoot, 'edited.tmp');

        await writeFile(tempPath, 'edited');

        const { documents } = await getUploadService().uploadFiles(
            [{ tempPath, hash: 'a'.repeat(64), filename: 'edited.jpg', mimetype: 'image/jpeg', size: 6 }],
            alice,
            undefined,
            undefined,
            undefined,
            source,
        );

        expect(await placeOf(documents[0]!.id)).toEqual({ ...OULUNKYLA, place: 'Oulunkylä, Helsinki' });

        const copied = await db.selectFrom('photo_metadata').select('gps_at').where('document_id', '=', documents[0]!.id).executeTakeFirstOrThrow();

        expect(copied.gps_at).toEqual(gpsAt);
    });

    it('fills the place of a row that has none', async () => {
        const id = await seedPhoto({});

        await fillMissingPhotoColumns(ctx.world().db, id, OULUNKYLA);

        expect(await placeOf(id)).toMatchObject(OULUNKYLA);
    });

    it('never joins a new district to a stored city', async () => {
        const id = await seedPhoto({ city: 'Kallio', country: 'Finland' });

        await fillMissingPhotoColumns(ctx.world().db, id, OULUNKYLA);

        expect(await placeOf(id)).toMatchObject({ district: null, city: 'Kallio', country: 'Finland', place_version: null });
    });
});
