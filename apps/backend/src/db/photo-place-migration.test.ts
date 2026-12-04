import { sql, type Kysely } from 'kysely';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

vi.mock('../db/kysely', () => ({ db: {} }));

import { seedDocument, seedUser } from '../testing/seed';
import { createTestDatabase, type TestDatabase } from '../testing/test-database';
import { describeDb } from '../testing/tool-world';
import { down, up } from './migrations/033_photo_place';

describeDb('migration 033 (photo place)', () => {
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

    const seedPhoto = (city: string | null, country: string | null) =>
        seedDocument(database.db, { userId, name: crypto.randomUUID() + '.jpg', mime: 'image/jpeg', photo: { city, country } });

    const matches = async (id: string, word: string): Promise<boolean> => {
        const { rows } = await sql`SELECT 1 FROM documents WHERE id = ${id} AND search_vector @@ to_tsquery('english', ${word})`.execute(database.db);

        return rows.length === 1;
    };

    const rebuild = (id: string) => sql`SELECT rebuild_document_search_vector(${id}::uuid)`.execute(database.db);

    const updatedAt = async (id: string) =>
        (await database.db.selectFrom('documents').select('updated_at').where('id', '=', id).executeTakeFirstOrThrow()).updated_at;

    /** A moment long before any test runs, so a later `updated_at` is certain to differ from it. */
    const LONG_AGO = new Date('2020-01-01T00:00:00.000Z');

    /** Writes `updated_at` itself: the trigger that sets it to now stays quiet inside a transaction that asks for that. */
    async function backdate(id: string): Promise<void> {
        await database.db.transaction().execute(async (trx) => {
            await sql`SELECT set_config('reverie.keep_updated_at', 'on', true)`.execute(trx);
            await trx.updateTable('documents').set({ updated_at: LONG_AGO }).where('id', '=', id).execute();
        });
    }

    it.each([
        ['Oulunkylä', 'Helsinki', 'Finland', 'Oulunkylä, Helsinki'],
        [null, 'Helsinki', 'Finland', 'Helsinki, Finland'],
        [null, 'Helsinki', null, 'Helsinki'],
        [null, null, 'Finland', 'Finland'],
        ['Oulunkylä', null, 'Finland', 'Oulunkylä'],
        [null, null, null, null],
    ])('generates the place of district %s, city %s, country %s', async (district, city, country, place) => {
        const id = await seedPhoto(city, country);
        const row = await database.db
            .updateTable('photo_metadata')
            .set({ district })
            .where('document_id', '=', id)
            .returning('place')
            .executeTakeFirstOrThrow();

        expect(row.place).toBe(place);
    });

    it('indexes the district for search', async () => {
        const id = await seedPhoto('Helsinki', 'Finland');

        await database.db.updateTable('photo_metadata').set({ district: 'Oulunkylä' }).where('document_id', '=', id).execute();
        await rebuild(id);

        expect(await matches(id, 'Oulunkylä')).toBe(true);
    });

    it('keeps updated_at only inside a transaction that asks for it', async () => {
        const id = await seedPhoto('Helsinki', 'Finland');

        await backdate(id);

        const before = await updatedAt(id);

        expect(before).toEqual(LONG_AGO);

        await database.db.transaction().execute(async (trx) => {
            await sql`SELECT set_config('reverie.keep_updated_at', 'on', true)`.execute(trx);
            await trx.updateTable('documents').set({ original_filename: 'quiet.jpg' }).where('id', '=', id).execute();
        });
        expect(await updatedAt(id)).toEqual(before);

        await database.db.updateTable('documents').set({ original_filename: 'renamed.jpg' }).where('id', '=', id).execute();
        expect((await updatedAt(id)).getTime()).toBeGreaterThan(before.getTime());
    });

    it('reverses and applies again, keeping city and country and the modification times', async () => {
        const id = await seedPhoto('Helsinki', 'Finland');

        await database.db.updateTable('photo_metadata').set({ district: 'Oulunkylä' }).where('document_id', '=', id).execute();
        await rebuild(id);
        await backdate(id);

        const before = await updatedAt(id);

        expect(before).toEqual(LONG_AGO);

        // The migrator runs a migration in a transaction.
        await untyped()
            .transaction()
            .execute((trx) => down(trx));

        const columns = await sql<{ column_name: string }>`
            SELECT column_name FROM information_schema.columns WHERE table_name = 'photo_metadata' AND column_name LIKE 'place%' OR column_name = 'district'
        `.execute(database.db);
        expect(columns.rows).toEqual([]);
        expect(await matches(id, 'Oulunkylä')).toBe(false);
        expect(await matches(id, 'Helsinki')).toBe(true);
        expect(await updatedAt(id)).toEqual(before);
        await database.db.updateTable('documents').set({ original_filename: 'down.jpg' }).where('id', '=', id).execute();
        expect((await updatedAt(id)).getTime()).toBeGreaterThan(before.getTime());

        await untyped()
            .transaction()
            .execute((trx) => up(trx));

        const row = await database.db.selectFrom('photo_metadata').select(['place', 'district']).where('document_id', '=', id).executeTakeFirstOrThrow();
        expect(row).toEqual({ place: 'Helsinki, Finland', district: null });
    });
});
