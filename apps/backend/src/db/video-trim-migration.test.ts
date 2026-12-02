import { sql, type Kysely } from 'kysely';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

vi.mock('../db/kysely', () => ({ db: {} }));

import { seedDocument, seedUser } from '../testing/seed';
import { createTestDatabase, type TestDatabase } from '../testing/test-database';
import { describeDb } from '../testing/tool-world';
import { down, up } from './migrations/038_video_trim';

describeDb('migration 038 (video trim)', () => {
    let database: TestDatabase;
    let userId: string;
    // Migrations are written against an untyped Kysely.
    const untyped = () => database.db as unknown as Kysely<unknown>;
    const run = (step: typeof up) =>
        untyped()
            .transaction()
            .execute((trx) => step(trx));
    const rowOf = async (id: string) => (await sql<Record<string, unknown>>`SELECT * FROM documents WHERE id = ${id}`.execute(database.db)).rows[0]!;

    beforeAll(async () => {
        database = await createTestDatabase();
        userId = await seedUser(database.db, 'owner');
    }, 60_000);
    afterAll(async () => {
        await database?.close();
    });

    const editColumns = {
        original_file_path: '/files/original.mp4',
        original_file_hash: 'a'.repeat(64),
        original_mime_type: 'video/mp4',
        original_size_bytes: 9000,
        original_width: 1920,
        original_height: 1080,
        original_duration_seconds: 60,
        edited_at: new Date(),
    };

    it('lets an edited video and an edited photo both be valid, with or without an original duration', async () => {
        const photo = await seedDocument(database.db, { userId, name: 'a.jpg', mime: 'image/jpeg' });
        const video = await seedDocument(database.db, { userId, name: 'a.mp4', mime: 'video/mp4' });

        // A photo has no duration: the column is outside the CHECK that ties the other edit columns together.
        await database.db
            .updateTable('documents')
            .set({ ...editColumns, original_duration_seconds: null, edit_recipe: { version: 1 } as never })
            .where('id', '=', photo)
            .execute();
        await database.db
            .updateTable('documents')
            .set({ ...editColumns, edit_recipe: { kind: 'video_trim', version: 1, start_ms: 0, end_ms: 1000 } })
            .where('id', '=', video)
            .execute();

        expect((await rowOf(photo))['original_duration_seconds']).toBeNull();
        expect((await rowOf(video))['original_duration_seconds']).toBe(60);
    });

    it('goes down to the whole original for a trimmed video, leaves an edited photo to 037, and comes back up', async () => {
        const video = await seedDocument(database.db, { userId, name: 'b.mp4', mime: 'video/mp4', hash: 'b'.repeat(64) });
        const photo = await seedDocument(database.db, { userId, name: 'b.jpg', mime: 'image/jpeg', hash: 'c'.repeat(64) });

        await database.db
            .updateTable('documents')
            .set({
                ...editColumns,
                edit_recipe: { kind: 'video_trim', version: 1, start_ms: 0, end_ms: 1000 },
                duration_seconds: 1,
                thumbnail_paths: { sm: 'thumbnails/x/sm.webp', md: 'thumbnails/x/md.webp', lg: 'thumbnails/x/lg.webp' },
                thumbnail_status: 'complete',
                transcode_status: 'complete',
            })
            .where('id', '=', video)
            .execute();
        await database.db
            .updateTable('documents')
            .set({ ...editColumns, original_duration_seconds: null, edit_recipe: { version: 1 } as never })
            .where('id', '=', photo)
            .execute();

        await run(down);

        expect(await rowOf(video)).toMatchObject({
            file_path: '/files/original.mp4',
            file_hash: 'a'.repeat(64),
            mime_type: 'video/mp4',
            width: 1920,
            height: 1080,
            duration_seconds: 60,
            thumbnail_paths: null,
            thumbnail_status: 'failed',
            transcode_status: 'pending',
            original_file_path: null,
            original_file_hash: null,
            edit_recipe: null,
            edited_at: null,
        });
        expect(Number((await rowOf(video))['size_bytes'])).toBe(9000);
        // The column is gone, and a photo's edit is left as it was (037's down owns it).
        expect(await rowOf(video)).not.toHaveProperty('original_duration_seconds');
        expect(await rowOf(photo)).toMatchObject({ original_file_path: '/files/original.mp4', edit_recipe: { version: 1 } });

        await run(up);

        expect(await rowOf(video)).toMatchObject({ original_duration_seconds: null });
    });
});
