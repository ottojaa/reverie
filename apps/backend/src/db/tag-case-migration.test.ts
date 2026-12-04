import { sql, type Kysely } from 'kysely';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../db/kysely', () => ({ db: {} }));

import { seedDocument, seedUser } from '../testing/seed';
import { createTestDatabase, type TestDatabase } from '../testing/test-database';
import { describeDb } from '../testing/tool-world';
import { down, up } from './migrations/034_tag_case';
import type { TagSource } from './schema';

type Tag = [tag: string, source?: TagSource];

describeDb('migration 034 (tags ignore case)', () => {
    let database: TestDatabase;
    let owner: string;
    let other: string;
    let ids: Record<string, string>;
    let day: number;

    // Migrations are written against an untyped Kysely, and the migrator runs each in a transaction.
    const migrate = (step: typeof up) => database.db.transaction().execute((trx) => step(trx as unknown as Kysely<unknown>));

    /** A document whose tag rows are created in the order they are listed, each later than the ones seeded before. */
    async function seed(name: string, userId: string, tags: Tag[]): Promise<void> {
        ids[name] = await seedDocument(database.db, { userId, name: name + '.pdf' });

        for (const [tag, source = 'user'] of tags) {
            const created_at = new Date(Date.UTC(2025, 0, ++day));

            await database.db.insertInto('document_tags').values({ document_id: ids[name]!, tag, source, created_at }).execute();
        }
    }

    async function tagsOf(name: string): Promise<string[]> {
        const rows = await database.db.selectFrom('document_tags').select(['tag', 'source']).where('document_id', '=', ids[name]!).execute();

        // Sorted here, by code point: the database's collation depends on the cluster.
        return rows.map((row) => `${row.tag} (${row.source})`).sort();
    }

    async function snapshot() {
        const tags = await database.db.selectFrom('document_tags').selectAll().orderBy('id').execute();
        const labels = await database.db.selectFrom('taught_labels').selectAll().orderBy('id').execute();
        const documents = await database.db
            .selectFrom('documents')
            .select(['id', 'updated_at', sql<string | null>`search_vector::text`.as('search')])
            .orderBy('id')
            .execute();

        return { tags, labels, documents };
    }

    let before: Awaited<ReturnType<typeof snapshot>>;

    beforeAll(async () => {
        database = await createTestDatabase();
    }, 60_000);
    afterAll(async () => {
        await database?.close();
    });

    // Every test gets the same library, seeded as it was before the migration and then migrated: a test may run the
    // migration again, break the indexes or take them down without another test seeing it.
    beforeEach(async () => {
        await sql`TRUNCATE users, documents, document_tags, taught_labels CASCADE`.execute(database.db);
        ids = {};
        day = 0;
        owner = await seedUser(database.db, 'owner');
        other = await seedUser(database.db, 'other');
        await migrate(down);

        // Most documents beats capitals: "collections" is on two, "Collections" on one.
        await seed('a', owner, [['Collections'], ['nordea']]);
        await seed('b', owner, [['collections'], ['Nordea']]);
        await seed('c', owner, [['collections'], ['Claude Code'], ['Google Photos']]);
        // A tie between two spellings with capitals goes to the earlier one.
        await seed('d', owner, [['Claude code']]);
        // Documents holding two spellings of one tag, one row per source to choose between.
        await seed('userWins', owner, [
            ['Memo', 'auto'],
            ['MEMO', 'taught'],
            ['memo', 'user'],
        ]);
        await seed('taughtWins', owner, [
            ['Memo', 'auto'],
            ['memo', 'taught'],
        ]);
        await seed('e', owner, [['Memo', 'auto']]);
        await seed('f', owner, [['Memo', 'auto']]);
        await seed('untouched', owner, [['receipt']]);
        // Another user's library keeps its own spelling.
        await seed('theirs', other, [['COLLECTIONS'], ['memo', 'taught']]);

        await database.db
            .insertInto('taught_labels')
            .values([
                { user_id: owner, name: 'memo', threshold: 0.8 },
                { user_id: other, name: 'memo', threshold: 0.8 },
            ])
            .execute();
        await sql`UPDATE documents SET search_vector = NULL, updated_at = '2025-06-01Z'`.execute(database.db);
        before = await snapshot();
        await migrate(up);
    });

    it('keeps the spelling on the most documents, then the one with capitals, then the earliest', async () => {
        expect(await tagsOf('a')).toEqual(['Nordea (user)', 'collections (user)']);
        expect(await tagsOf('b')).toEqual(['Nordea (user)', 'collections (user)']);
        expect(await tagsOf('d')).toEqual(['Claude Code (user)']);
        expect(await tagsOf('c')).toEqual(['Claude Code (user)', 'Google Photos (user)', 'collections (user)']);
    });

    it('leaves a document one row per tag: the user’s, else the taught one', async () => {
        // "Memo" is on four of the owner's documents, "memo" on two and "MEMO" on one.
        expect(await tagsOf('userWins')).toEqual(['Memo (user)']);
        expect(await tagsOf('taughtWins')).toEqual(['Memo (taught)']);
    });

    it('keeps each user’s spelling to their own library, labels included', async () => {
        expect(await tagsOf('theirs')).toEqual(['COLLECTIONS (user)', 'memo (taught)']);

        const labels = await database.db.selectFrom('taught_labels').select(['user_id', 'name']).execute();

        expect(labels).toHaveLength(2);
        expect(labels).toEqual(
            expect.arrayContaining([
                { user_id: owner, name: 'Memo' },
                { user_id: other, name: 'memo' },
            ]),
        );
    });

    it('rebuilds the search text of the changed documents only, without moving updated_at', async () => {
        const after = await snapshot();
        const rebuilt = after.documents.filter((document) => document.search !== null).map((document) => document.id);
        // `b`, `c`, `e` and `f` already had the kept spellings; `untouched` and `theirs` have nothing to merge.
        const changed = ['a', 'd', 'userWins', 'taughtWins'].map((name) => ids[name]!);

        expect(rebuilt.sort()).toEqual(changed.sort());
        expect(after.documents.map((document) => document.updated_at)).toEqual(before.documents.map((document) => document.updated_at));
    });

    it('changes nothing on a second run', async () => {
        const first = await snapshot();

        await migrate(up);

        expect(await snapshot()).toEqual(first);
    });

    it('refuses a tag the document already holds in another case, and a second label for a tag', async () => {
        const tag = database.db.insertInto('document_tags').values({ document_id: ids.e!, tag: 'MEMO', source: 'user' });
        const label = database.db.insertInto('taught_labels').values({ user_id: owner, name: 'MEMO', threshold: 0.8 });

        await expect(tag.execute()).rejects.toThrow('document_tags_document_id_lower_tag_unique');
        await expect(label.execute()).rejects.toThrow('taught_labels_user_id_lower_name_unique');
    });

    it('lets the old rows back in after down()', async () => {
        await migrate(down);

        await database.db.insertInto('document_tags').values({ document_id: ids.e!, tag: 'MEMO', source: 'user' }).execute();

        expect(await tagsOf('e')).toEqual(['MEMO (user)', 'Memo (auto)']);
    });
});
