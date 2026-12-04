import { PhotoEditRecipeSchema } from '@reverie/shared';
import { sql, type Kysely } from 'kysely';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

vi.mock('../db/kysely', () => ({ db: {} }));

import { seedDocument, seedUser } from '../testing/seed';
import { createTestDatabase, type TestDatabase } from '../testing/test-database';
import { describeDb } from '../testing/tool-world';
import { down, up } from './migrations/037_photo_edit';

describeDb('migration 037 (photo edit)', () => {
    let database: TestDatabase;
    let userId: string;
    // Migrations are written against an untyped Kysely.
    const untyped = () => database.db as unknown as Kysely<unknown>;
    const run = (step: typeof up) =>
        untyped()
            .transaction()
            .execute((trx) => step(trx));

    beforeAll(async () => {
        database = await createTestDatabase();
        userId = await seedUser(database.db, 'owner');
    }, 60_000);
    afterAll(async () => {
        await database?.close();
    });

    /** A moment long before any test runs, so a later `updated_at` is certain to differ from it. */
    const LONG_AGO = new Date('2020-01-01T00:00:00.000Z');

    /** Writes `updated_at` itself: the trigger that sets it to now stays quiet inside a transaction that asks for that. */
    async function backdate(id: string): Promise<void> {
        await database.db.transaction().execute(async (trx) => {
            await sql`SELECT set_config('reverie.keep_updated_at', 'on', true)`.execute(trx);
            await trx.updateTable('documents').set({ updated_at: LONG_AGO }).where('id', '=', id).execute();
        });
    }

    const editColumns = {
        original_file_path: '/files/original.jpg',
        original_file_hash: 'a'.repeat(64),
        original_mime_type: 'image/heic',
        original_size_bytes: 4000,
        original_width: 4000,
        original_height: 3000,
        edit_recipe: PhotoEditRecipeSchema.parse({ version: 1 }),
        edited_at: new Date(),
    };

    it('lets a row be unedited or fully edited, and nothing between', async () => {
        const id = await seedDocument(database.db, { userId, name: 'a.jpg', mime: 'image/jpeg' });
        const update = (values: Partial<typeof editColumns>) => database.db.updateTable('documents').set(values).where('id', '=', id).execute();

        await expect(update({ original_file_path: '/files/original.jpg' })).rejects.toThrow(/documents_edit_columns_together/);
        await expect(update({ ...editColumns, edit_recipe: null as never })).rejects.toThrow(/documents_edit_columns_together/);
        await update(editColumns);
        // Width and height may be unknown, as they may be on the row itself.
        await update({ original_width: null as never, original_height: null as never });
    });

    it('goes down to the original as the shown file and up again with the columns empty', async () => {
        const id = await seedDocument(database.db, { userId, name: 'edited.heic', mime: 'image/jpeg', hash: 'b'.repeat(64) });

        await database.db
            .updateTable('documents')
            .set({
                ...editColumns,
                thumbnail_paths: { sm: 'thumbnails/x/sm.webp', md: 'thumbnails/x/md.webp', lg: 'thumbnails/x/lg.webp' },
                thumbnail_status: 'complete',
                width: 800,
                height: 600,
            })
            .where('id', '=', id)
            .execute();

        await backdate(id);

        const before = await database.db.selectFrom('documents').select('updated_at').where('id', '=', id).executeTakeFirstOrThrow();

        expect(before.updated_at).toEqual(LONG_AGO);

        await run(down);

        const reverted = await sql<Record<string, unknown>>`SELECT * FROM documents WHERE id = ${id}`.execute(database.db);
        const row = reverted.rows[0]!;

        expect(row).toMatchObject({
            file_path: '/files/original.jpg',
            file_hash: 'a'.repeat(64),
            mime_type: 'image/heic',
            width: 4000,
            height: 3000,
            thumbnail_paths: null,
            thumbnail_status: 'failed',
        });
        expect(Number(row['size_bytes'])).toBe(4000);
        expect((row['updated_at'] as Date).getTime()).toBeGreaterThan(LONG_AGO.getTime());
        expect(Object.keys(row).filter((column) => [...Object.keys(editColumns)].includes(column))).toEqual([]);

        await run(up);

        const again = await database.db.selectFrom('documents').selectAll().where('id', '=', id).executeTakeFirstOrThrow();

        expect(again).toMatchObject({ file_hash: 'a'.repeat(64), original_file_path: null, original_file_hash: null, edit_recipe: null, edited_at: null });
    });
});
