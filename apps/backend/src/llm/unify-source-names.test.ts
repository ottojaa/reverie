import { sql, type Kysely } from 'kysely';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import type { Database, TagSource } from '../db/schema';
import { seedDocument, seedUser } from '../testing/seed.js';
import { createTestDatabase, type TestDatabase } from '../testing/test-database.js';
import { describeDb } from '../testing/tool-world.js';
import { unifySourceNames } from './unify-source-names.js';

describeDb('unifying stored source names', () => {
    let database: TestDatabase;
    let db: Kysely<Database>;
    let userId: string;

    beforeAll(async () => {
        database = await createTestDatabase();
        db = database.db;
        userId = await seedUser(db, 'owner');
    }, 60_000);
    afterAll(async () => {
        await database?.close();
    });
    beforeEach(async () => {
        await db.deleteFrom('documents').execute();
    });

    /** A stored image result as the image call wrote it: the name in the metadata, as a product entity and as an auto tag. */
    async function seedNamed(name: string, options: { owner?: string; tags?: [string, TagSource][]; deleted?: boolean } = {}) {
        const owner = options.owner ?? userId;
        const id = await seedDocument(db, { userId: owner, name: crypto.randomUUID() + '.png', mime: 'image/png', deleted: options.deleted });

        await db
            .insertInto('llm_results')
            .values({
                document_id: id,
                summary: 'A screenshot',
                metadata: {
                    type: 'image_understanding',
                    appOrSource: name,
                    entities: [{ type: 'product', canonical_name: name, raw_text: name }],
                    topics: ['albums'],
                },
                token_count: null,
                processing_type: 'image_understanding',
            })
            .execute();

        for (const [tag, source] of options.tags ?? [[name, 'auto']]) {
            await db.insertInto('document_tags').values({ document_id: id, tag, source }).execute();
        }

        await sql`SELECT rebuild_document_search_vector(${id}::uuid)`.execute(db);

        return id;
    }

    async function load(id: string) {
        const row = await db.selectFrom('llm_results').select('metadata').where('document_id', '=', id).executeTakeFirstOrThrow();
        const tags = await db.selectFrom('document_tags').select(['tag', 'source']).where('document_id', '=', id).orderBy('tag').execute();

        return { metadata: row.metadata, tags: tags.map((t) => `${t.tag} (${t.source})`) };
    }

    async function isFound(id: string, word: string) {
        const row = await db
            .selectFrom('documents')
            .select(sql<boolean>`search_vector @@ plainto_tsquery('simple', ${word})`.as('found'))
            .where('id', '=', id)
            .executeTakeFirstOrThrow();

        return row.found;
    }

    async function run(apply: boolean) {
        let output = '';

        await unifySourceNames(db, { apply }, (text) => (output += text));

        return output;
    }

    it('prints the mapping on a dry run and writes nothing', async () => {
        await seedNamed('Google Photos');
        await seedNamed('Google Photos');
        const suffixed = await seedNamed('Google Photos app');
        await seedNamed('google photos', { deleted: true });
        await seedNamed('Google Drive');
        const before = await load(suffixed);

        expect(await run(false)).toBe(
            '"Google Photos app" -> "Google Photos"  (documents: 1)\n' +
                '"google photos" -> "Google Photos"  (documents: 1)\n' +
                'Dry run, nothing written. Documents to change: 2 of 5. Run again with --apply to write.\n',
        );
        expect(await load(suffixed)).toEqual(before);
    });

    it('updates the metadata, the entity, the auto tag and the search text, and a second run changes nothing', async () => {
        await seedNamed('Photos Library');
        await seedNamed('Photos Library');
        const respelled = await seedNamed('PhotosLibrary Application', {
            tags: [
                ['PhotosLibrary Application', 'auto'],
                ['photos-library', 'auto'],
                ['albums', 'auto'],
                ['photoslibrary app', 'user'],
            ],
        });
        const plain = await seedNamed('photos library');
        const drive = await seedNamed('Google Drive');
        const driveBefore = await load(drive);

        expect(await isFound(plain, 'library')).toBe(true);
        expect(await run(true)).toContain('Documents changed: 2 of 5.');

        expect(await load(plain)).toEqual({
            metadata: expect.objectContaining({
                appOrSource: 'Photos Library',
                entities: [{ type: 'product', canonical_name: 'Photos Library', raw_text: 'photos library' }],
            }),
            tags: ['Photos Library (auto)'],
        });
        // The user's tag names the source already: the auto spellings go, and the user's stays as it is.
        expect(await load(respelled)).toEqual({
            metadata: expect.objectContaining({ appOrSource: 'Photos Library' }),
            tags: ['albums (auto)', 'photoslibrary app (user)'],
        });
        expect(await load(drive)).toEqual(driveBefore);

        expect(await run(true)).toBe('Documents changed: 0 of 5.\n');
    });

    it('leaves one auto tag when a document holds several spellings, and rebuilds its search text', async () => {
        await seedNamed('Git Hub');
        await seedNamed('Git Hub');
        const id = await seedNamed('GitHub', {
            tags: [
                ['GitHub', 'auto'],
                ['github app', 'auto'],
            ],
        });

        expect(await isFound(id, 'hub')).toBe(false);
        await run(true);

        expect((await load(id)).tags).toEqual(['Git Hub (auto)']);
        expect(await isFound(id, 'hub')).toBe(true);
    });

    it('picks names per user', async () => {
        const other = await seedUser(db, crypto.randomUUID());

        await seedNamed('SLACK');
        await seedNamed('SLACK');
        const theirs = await seedNamed('Slack', { owner: other });

        await run(true);

        expect((await load(theirs)).metadata).toMatchObject({ appOrSource: 'Slack' });
    });
});
