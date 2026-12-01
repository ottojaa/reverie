import { expect, it, vi } from 'vitest';

vi.mock('../db/kysely', async () => ({ db: (await import('../testing/db-proxy.js')).dbProxy.db }));

import { updateSearchIndex } from '../llm/llm-store';
import { seedDocument, seedUser } from '../testing/seed';
import { describeDb, refusal, run } from '../testing/tool-world';
import { useWriteFixtures } from '../testing/write-fixtures';

/** Tags as they are written: added, removed and restored ignoring case, always under the library's one spelling. */

const { alice, db, newDoc } = useWriteFixtures();

async function tagsOf(documentId: string): Promise<string[]> {
    const rows = await db().selectFrom('document_tags').select(['tag', 'source']).where('document_id', '=', documentId).execute();

    return rows.map((row) => `${row.tag} (${row.source})`).sort();
}

const found = async (tag: string): Promise<string[]> => {
    const output = await run(alice(), 'search_documents', { tags: [tag] });

    return output.rows.map((row: { id: string }) => row.id).sort();
};

describeDb('add_tags across case', () => {
    it('stores the spelling the library already holds', async () => {
        await newDoc({ tags: ['Memo'] });
        const id = await newDoc();
        const out = await run(alice(), 'add_tags', { document_ids: [id], tags: ['memo'] });

        expect(out).toMatchObject({ tags_added: 1 });
        expect(await tagsOf(id)).toEqual(['Memo (user)']);
        expect(await found('MEMO')).toContain(id);
    });

    it('adds nothing to a document that holds the tag in another case', async () => {
        const id = await newDoc({ tags: ['Receipts'] });
        const out = await run(alice(), 'add_tags', { document_ids: [id], tags: ['RECEIPTS'] });

        expect(out).toMatchObject({ tags_added: 0 });
        expect(await tagsOf(id)).toEqual(['Receipts (user)']);
    });

    it('takes one of two spellings of a new tag given together', async () => {
        const id = await newDoc();

        await run(alice(), 'add_tags', { document_ids: [id], tags: ['Fresh', 'fresh'] });

        expect(await tagsOf(id)).toEqual(['Fresh (user)']);
    });

    it('keeps another user’s spelling out of this library', async () => {
        const other = await seedUser(db(), 'tag-neighbour');

        await seedDocument(db(), { userId: other, name: 'theirs.pdf', tags: ['NEIGHBOUR'] });
        const id = await newDoc();

        await run(alice(), 'add_tags', { document_ids: [id], tags: ['neighbour'] });

        expect(await tagsOf(id)).toEqual(['neighbour (user)']);
    });

    it('is undone even if the tag has been respelled since', async () => {
        const id = await newDoc();
        const out = await run(alice(), 'add_tags', { document_ids: [id], tags: ['later'] });

        await db().updateTable('document_tags').set({ tag: 'Later' }).where('document_id', '=', id).execute();
        await run(alice(), 'undo_write', { audit_id: out.audit_id });

        expect(await tagsOf(id)).toEqual([]);
    });
});

describeDb('remove_tags across case', () => {
    it('removes the tag whatever case names it, and undo puts it back', async () => {
        const id = await newDoc({ tags: ['Invoices', 'kept'] });
        const out = await run(alice(), 'remove_tags', { document_ids: [id], tags: ['invoices'] });

        expect(out).toMatchObject({ tags_removed: 1 });
        expect(await tagsOf(id)).toEqual(['kept (user)']);

        await run(alice(), 'undo_write', { audit_id: out.audit_id });

        expect(await tagsOf(id)).toEqual(['Invoices (user)', 'kept (user)']);
    });

    it('restores under the spelling the library holds by then', async () => {
        const id = await newDoc({ tags: ['solo'] });
        const out = await run(alice(), 'remove_tags', { document_ids: [id], tags: ['solo'] });

        await run(alice(), 'add_tags', { document_ids: [await newDoc()], tags: ['SOLO'] });
        await run(alice(), 'undo_write', { audit_id: out.audit_id });

        expect(await tagsOf(id)).toEqual(['SOLO (user)']);
    });

    it('refuses the undo when the tag was added again in another case', async () => {
        const id = await newDoc({ tags: ['Twice'] });
        const out = await run(alice(), 'remove_tags', { document_ids: [id], tags: ['Twice'] });

        await db().insertInto('document_tags').values({ document_id: id, tag: 'TWICE', source: 'user' }).execute();

        expect(await refusal(alice(), 'undo_write', { audit_id: out.audit_id })).toMatch(/added again/);
    });
});

describeDb('LLM tags', () => {
    const analyse = (id: string, tags: string[]) => updateSearchIndex({ id, user_id: alice() }, { tags, topics: [], entities: [] });

    it('take the spelling the library already holds', async () => {
        await newDoc({ tags: ['Statements'] });
        const id = await newDoc();

        await analyse(id, ['statements', 'unheard']);

        expect(await tagsOf(id)).toEqual(['Statements (auto)', 'unheard (auto)']);
    });

    it('keep a spelling only the reprocessed document was using', async () => {
        const id = await newDoc();

        await analyse(id, ['OnlyHere']);
        await analyse(id, ['onlyhere']);

        expect(await tagsOf(id)).toEqual(['OnlyHere (auto)']);
    });

    it('do not repeat a tag the document holds from a label', async () => {
        const id = await newDoc();

        await db().insertInto('document_tags').values({ document_id: id, tag: 'Taught', source: 'taught' }).execute();
        await analyse(id, ['taught']);

        expect(await tagsOf(id)).toEqual(['Taught (taught)']);
    });
});
