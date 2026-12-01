import type { Kysely } from 'kysely';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../db/kysely', () => ({ db: {} }));

import { findDocumentsMissingMediaRead } from '../media/media-read';
import { seedDocument, seedUser, type SeedDocument } from '../testing/seed';
import { createTestDatabase, type TestDatabase } from '../testing/test-database';
import { describeDb } from '../testing/tool-world';
import { down, up } from './migrations/036_utc_only_capture';

describeDb('migration 036 (UTC-only capture times)', () => {
    let database: TestDatabase;
    let userId: string;
    // Migrations are written against an untyped Kysely, and the migrator runs one in a transaction.
    const migrate = (step: typeof up) => (database.db as unknown as Kysely<unknown>).transaction().execute((trx) => step(trx));

    beforeAll(async () => {
        database = await createTestDatabase();
        userId = await seedUser(database.db, 'owner');
    }, 60_000);
    afterAll(async () => {
        await database?.close();
    });
    beforeEach(async () => {
        await database.db.deleteFrom('documents').execute();
    });

    const takenAt = new Date('2026-11-27T19:47:26Z');
    const seed = (name: string, takenAtOffset: string | null, extra: Partial<SeedDocument> = {}) =>
        seedDocument(database.db, {
            userId,
            name,
            mime: 'video/mp4',
            mediaReadAt: new Date('2026-01-01T00:00:00Z'),
            photo: { takenAt, takenAtOffset },
            ...extra,
        });
    const documents = () => database.db.selectFrom('documents').select(['id', 'updated_at', 'media_read_at']).orderBy('id').execute();
    const offsetOf = async (id: string) =>
        (await database.db.selectFrom('photo_metadata').select('taken_at_offset').where('document_id', '=', id).executeTakeFirstOrThrow()).taken_at_offset;

    it('marks only live videos at +00:00 unread and clears their offset, keeping modification times', async () => {
        const wanted = [await seed('a.mp4', '+00:00'), await seed('b.mov', '+00:00', { mime: 'video/quicktime' })].sort();
        const kept = [
            [await seed('trashed.mp4', '+00:00', { deleted: true }), '+00:00'],
            [await seed('photo.jpg', '+00:00', { mime: 'image/jpeg' }), '+00:00'],
            [await seed('local.mov', '+02:00'), '+02:00'],
            [await seed('unknown.mp4', null), null],
        ] as const;
        const before = await documents();

        await migrate(up);

        const after = await documents();

        expect(after.filter((row) => row.media_read_at === null).map((row) => row.id)).toEqual(wanted);
        expect(after.map((row) => row.updated_at)).toEqual(before.map((row) => row.updated_at));
        expect(await findDocumentsMissingMediaRead(database.db, null, 10)).toEqual(wanted);
        expect(await Promise.all(wanted.map(offsetOf))).toEqual([null, null]);
        expect(await Promise.all(kept.map(([id]) => offsetOf(id)))).toEqual(kept.map(([, offset]) => offset));
    });

    it('turns the UTC-only marker back into +00:00 on the way down, keeping modification times', async () => {
        const utcOnly = await seed('utc.mp4', '-00:00');
        const local = await seed('local.mov', '+02:00');
        const before = await documents();

        await migrate(down);

        expect(await offsetOf(utcOnly)).toBe('+00:00');
        expect(await offsetOf(local)).toBe('+02:00');
        expect(await documents()).toEqual(before);
    });
});
