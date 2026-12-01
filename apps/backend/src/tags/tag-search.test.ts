import { beforeAll, expect, it, vi } from 'vitest';

vi.mock('../db/kysely', async () => ({ db: (await import('../testing/db-proxy.js')).dbProxy.db }));

import { SearchQuerySchema, type DocumentSearchResult } from '@reverie/shared';
import { search, suggest } from '../search/search.service';
import { seedDocument, seedUser } from '../testing/seed.js';
import { describeDb, run, useWorld } from '../testing/tool-world.js';

/** Tags as they are found: filtered, counted and suggested ignoring case, each shown under one spelling. */

describeDb('searching by tag', () => {
    const ctx = useWorld();
    let userId: string;

    beforeAll(async () => {
        const { db } = ctx.world();
        userId = await seedUser(db, 'tagged');
        const seed = (name: string, tags: string[]) => seedDocument(db, { userId, name, tags });

        await seed('upper.pdf', ['Collections', 'Nordea']);
        await seed('lower.pdf', ['collections']);
        await seed('other.pdf', ['receipt']);
        await seed('upper-too.pdf', ['Collections']);
    }, 60_000);

    async function find(q: string) {
        const response = await search(SearchQuerySchema.parse({ q, limit: 100, include_facets: true }), { userId });
        const documents = response.results.filter((result): result is DocumentSearchResult => result.result_type === 'document');

        return { names: documents.map((document) => document.filename).sort(), facets: response.facets?.tags ?? [] };
    }

    const COLLECTED = ['lower.pdf', 'upper-too.pdf', 'upper.pdf'];

    it.each(['tag:collections', 'tag:Collections', 'tag:COLLECTIONS'])('%s finds every spelling', async (q) => {
        expect((await find(q)).names).toEqual(COLLECTED);
    });

    it('excludes every spelling when the tag is negated', async () => {
        expect((await find('-tag:collections')).names).toEqual(['other.pdf']);
        expect((await find('-tag:NORDEA -tag:Receipt')).names).toEqual(['lower.pdf', 'upper-too.pdf']);
    });

    it('needs every listed tag, whatever its case', async () => {
        expect((await find('tag:collections tag:NORDEA')).names).toEqual(['upper.pdf']);
    });

    it('filters the agent’s search the same way', async () => {
        const output = await run(userId, 'search_documents', { query: 'tag:collections' });

        expect(output.total).toBe(COLLECTED.length);
    });

    it('counts the spellings as one tag, under the most used spelling, selected whatever case asked for it', async () => {
        const { facets } = await find('tag:collections');

        expect(facets.filter((item) => item.name.toLowerCase() === 'collections')).toEqual([{ name: 'Collections', count: 3, selected: true }]);
    });

    it('keeps a selected tag that nothing matches listed as it was written', async () => {
        const { facets } = await find('tag:NoSuchTag');

        expect(facets).toContainEqual({ name: 'NoSuchTag', count: 0, selected: true });
    });

    it('suggests one spelling per tag', async () => {
        expect(await suggest({ type: 'tag', q: 'COLL', limit: 10 }, userId)).toEqual(['Collections']);
    });
});
