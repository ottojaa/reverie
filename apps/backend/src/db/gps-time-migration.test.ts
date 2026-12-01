import type { Kysely } from 'kysely';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

vi.mock('../db/kysely', () => ({ db: {} }));

import { findDocumentsMissingMediaRead } from '../media/media-read';
import { seedDocument, seedUser, type SeedDocument } from '../testing/seed';
import { createTestDatabase, type TestDatabase } from '../testing/test-database';
import { describeDb } from '../testing/tool-world';
import { down, up } from './migrations/035_gps_time';

describeDb('migration 035 (GPS time)', () => {
    let database: TestDatabase;
    let userId: string;
    // Migrations are written against an untyped Kysely.
    const untyped = () => database.db as unknown as Kysely<unknown>;

    beforeAll(async () => {
        database = await createTestDatabase();
        userId = await seedUser(database.db, 'owner');
    }, 60_000);
    afterAll(async () => {
        await database?.close();
    });

    const read = new Date('2026-01-01T00:00:00Z');
    const position = { latitude: 60.1699, longitude: 24.9384 };
    const seed = (name: string, extra: Partial<SeedDocument> = {}) =>
        seedDocument(database.db, { userId, name, mime: 'image/jpeg', mediaReadAt: read, photo: position, ...extra });
    const stateOf = () => database.db.selectFrom('documents').select(['id', 'updated_at', 'media_read_at']).orderBy('id').execute();

    it('marks only live photos with a position unread, keeping their modification times', async () => {
        const wanted = [await seed('a.jpg'), await seed('b.heic', { mime: 'image/heic' })].sort();

        await seed('latitude-only.jpg', { photo: { latitude: 60.1699 } });
        await seed('no-position.jpg', { photo: { cameraMake: 'Canon' } });
        await seed('no-metadata.jpg', { photo: undefined });
        await seed('trashed.jpg', { deleted: true });
        await seed('video.mov', { mime: 'video/quicktime' });

        // The migrator runs a migration in a transaction.
        await untyped()
            .transaction()
            .execute((trx) => down(trx));

        const before = await stateOf();

        await untyped()
            .transaction()
            .execute((trx) => up(trx));

        const after = await stateOf();

        expect(after.filter((row) => row.media_read_at === null).map((row) => row.id)).toEqual(wanted);
        expect(after.map((row) => row.updated_at)).toEqual(before.map((row) => row.updated_at));
        expect(await findDocumentsMissingMediaRead(database.db, null, 10)).toEqual(wanted);
    });
});
