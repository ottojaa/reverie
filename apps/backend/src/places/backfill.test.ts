import { sql, type Kysely } from 'kysely';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../db/kysely', async () => ({ db: (await import('../testing/db-proxy.js')).dbProxy.db }));

import { SearchQuerySchema, SuggestQuerySchema } from '@reverie/shared';
import type { Database } from '../db/schema';
import { search, suggest } from '../search/search.service';
import { setSemanticSearch } from '../search/semantic-rank';
import { dbProxy } from '../testing/db-proxy.js';
import { createFakeSelectionPort } from '../testing/fake-selection-port';
import { useFixturePlaces } from '../testing/places-fixture';
import { seedDocument, seedUser } from '../testing/seed';
import { createTestDatabase, type TestDatabase } from '../testing/test-database';
import { describeDb, run } from '../testing/tool-world';
import { setSelectionPort } from '../tools/selection.store';
import { backfillPlaces } from './backfill';

describeDb('the place backfill', () => {
    let database: TestDatabase;
    let db: Kysely<Database>;
    let userId: string;
    let remove: () => void;
    let cursors: string[];

    // Undone here, not at the end of a test body: a failed assertion must not leave the stub or the spy for the next test.
    afterEach(() => {
        vi.unstubAllEnvs();
        vi.restoreAllMocks();
    });

    // The backfill walks every photo in the database, so each test starts from an empty one.
    beforeEach(async () => {
        await sql`TRUNCATE users, documents CASCADE`.execute(db);
        cursors = [];
        userId = await seedUser(db, 'owner');
    });

    const backfill = (after: string | null = null) => backfillPlaces(db, after, async (cursor) => void cursors.push(cursor));

    /** A photo as the old geocoder left it. */
    const seedPhoto = (name: string, latitude: number | null, longitude: number | null) =>
        seedDocument(db, { userId, name, mime: 'image/jpeg', photo: { latitude, longitude, city: 'Kallio', country: 'Finland' } });

    /** A photo in Oulunkylä, one in the middle of the Atlantic and one without coordinates. */
    async function seedPhotos() {
        return {
            oulunkyla: await seedPhoto('IMG_1.jpg', 60.2295, 24.9655),
            nowhere: await seedPhoto('IMG_2.jpg', 35, -40),
            unlocated: await seedPhoto('IMG_3.jpg', null, null),
        };
    }

    const placeOf = (id: string) =>
        db
            .selectFrom('photo_metadata')
            .select(['district', 'city', 'country', 'place', 'place_version'])
            .where('document_id', '=', id)
            .executeTakeFirstOrThrow();

    const updatedAt = async (id: string) => (await db.selectFrom('documents').select('updated_at').where('id', '=', id).executeTakeFirstOrThrow()).updated_at;

    const found = async (q: string) =>
        (await search(SearchQuerySchema.parse({ q }), { userId })).results.map((r) => (r.result_type === 'document' ? r.document_id : null));

    beforeAll(async () => {
        remove = await useFixturePlaces();
        database = await createTestDatabase();
        db = database.db;
        dbProxy.use(db);
        setSelectionPort(createFakeSelectionPort());
        // Words and filters only: no model service.
        setSemanticSearch({ load: async () => ({ active: false, text: [], image: [], ids: [], fullTextDepth: 70 }), probe: async () => null });
    }, 60_000);
    afterAll(async () => {
        await database?.close();
        remove?.();
    });

    it('rewrites each stored coordinate once, without marking the document modified', async () => {
        const { oulunkyla, nowhere, unlocated } = await seedPhotos();
        const before = await updatedAt(oulunkyla);

        expect(await backfill()).toBe(2);

        expect(await placeOf(oulunkyla)).toEqual({
            district: 'Oulunkylä',
            city: 'Helsinki',
            country: 'Finland',
            place: 'Oulunkylä, Helsinki',
            place_version: expect.any(String),
        });
        // The old city does not survive next to the new answer, even when the answer is "unknown".
        expect(await placeOf(nowhere)).toMatchObject({ district: null, city: null, country: null, place: null });
        expect(await placeOf(unlocated)).toMatchObject({ city: 'Kallio', place_version: null });
        expect(await updatedAt(oulunkyla)).toEqual(before);

        expect(await backfill()).toBe(0);
    });

    it('is found by location filter, district text and suggestion', async () => {
        const { oulunkyla } = await seedPhotos();

        await backfill();

        expect(await found('location:Helsinki')).toEqual([oulunkyla]);
        expect(await found('location:Oulunkylä')).toEqual([oulunkyla]);
        expect(await found('Oulunkylä')).toEqual([oulunkyla]);
        expect(await suggest(SuggestQuerySchema.parse({ type: 'location', q: 'oulun' }), userId)).toEqual(['Oulunkylä']);

        const output = await run(userId, 'search_documents', { query: 'Oulunkylä' });
        expect(output.rows).toMatchObject([{ place: 'Oulunkylä, Helsinki' }]);
    });

    it('goes through more than a page, saving where it got to, and resumes from there', async () => {
        await sql`
            WITH added AS (
                INSERT INTO documents (user_id, file_path, file_hash, original_filename, mime_type, size_bytes)
                SELECT ${userId}::uuid, '/bulk/' || n, 'bulk' || n, 'bulk' || n || '.jpg', 'image/jpeg', 1 FROM generate_series(1, 501) AS n
                RETURNING id
            )
            INSERT INTO photo_metadata (document_id, latitude, longitude) SELECT id, 60.1843, 24.9503 FROM added
        `.execute(db);
        cursors.length = 0;

        const ids = (
            await db
                .selectFrom('photo_metadata')
                .select('document_id')
                .where('place_version', 'is', null)
                .where('latitude', 'is not', null)
                .orderBy('document_id')
                .execute()
        ).map((row) => row.document_id);

        expect(await backfill(ids[0])).toBe(500);
        expect(cursors).toEqual([ids[500]]);
        expect(await backfill()).toBe(1);
    });

    it('changes nothing without a dataset', async () => {
        const { oulunkyla } = await seedPhotos();

        await backfill();
        await db.updateTable('photo_metadata').set({ place_version: 'older' }).where('document_id', '=', oulunkyla).execute();
        vi.resetModules();
        vi.stubEnv('PLACES_DATA_PATH', '');

        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const fresh = await import('./backfill.js');

        expect(await fresh.backfillPlaces(db, null, async () => {})).toBe(0);
        expect(await placeOf(oulunkyla)).toMatchObject({ city: 'Helsinki', place_version: 'older' });
    });
});
