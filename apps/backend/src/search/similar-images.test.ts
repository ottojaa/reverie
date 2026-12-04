import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';

vi.mock('../db/kysely', async () => ({ db: (await import('../testing/db-proxy.js')).dbProxy.db }));

import type { Kysely } from 'kysely';
import type { Database } from '../db/schema';
import { toVectorLiteral } from '../embeddings/embedding.repository';
import { dbProxy } from '../testing/db-proxy.js';
import { IMAGE_DIMENSIONS, IMAGE_MODEL, leaning } from '../testing/fake-ml.js';
import { seedDocument, seedFolder, seedUser } from '../testing/seed.js';
import { createTestDatabase, type TestDatabase } from '../testing/test-database.js';
import { describeDb } from '../testing/tool-world.js';
import { parseQuery } from './query-parser';
import { findSimilarImages } from './similar-images';

interface Library {
    userId: string;
    source: string;
    vaultId: string;
    /** The visible images of the owner, nearest first. */
    near: string[];
}

describeDb('similar images', () => {
    let database: TestDatabase;
    let db: Kysely<Database>;
    let lib: Library;

    async function embed(documentId: string, cosine: number, model: { name: string; revision: string } = IMAGE_MODEL) {
        await db
            .insertInto('document_image_embeddings')
            .values({
                document_id: documentId,
                content_hash: 'h',
                model: model.name,
                model_version: model.revision,
                embedding: toVectorLiteral(leaning(IMAGE_DIMENSIONS, 0, cosine)),
            })
            .execute();
    }

    /** An owner with a source image, four visible neighbours and four images that must never show up, all of their own. */
    async function seedLibrary(): Promise<Library> {
        const label = crypto.randomUUID();
        const userId = await seedUser(db, 'owner-' + label);
        const otherId = await seedUser(db, 'other-' + label);
        const vault = await seedFolder(db, userId, 'vault', { isPrivate: true });
        const source = await seedDocument(db, { userId, name: 'source.jpg', mime: 'image/jpeg' });
        const near: string[] = [];

        await embed(source, 1);

        for (const [index, cosine] of [0.9, 0.7, 0.5, 0.3].entries()) {
            near.push(await seedDocument(db, { userId, name: `near${index}.jpg`, mime: 'image/jpeg' }));
            await embed(near[index]!, cosine);
        }

        const hidden = [
            await seedDocument(db, { userId, name: 'private.jpg', mime: 'image/jpeg', folderId: vault.id }),
            await seedDocument(db, { userId, name: 'trashed.jpg', mime: 'image/jpeg', deleted: true }),
            await seedDocument(db, { userId: otherId, name: 'foreign.jpg', mime: 'image/jpeg' }),
        ];
        const differentModel = await seedDocument(db, { userId, name: 'old-model.jpg', mime: 'image/jpeg' });

        for (const id of hidden) await embed(id, 0.99);

        await embed(differentModel, 0.99, { name: 'older-image-model', revision: 'rev-0' });

        return { userId, source, vaultId: vault.id, near };
    }

    beforeAll(async () => {
        database = await createTestDatabase();
        db = database.db;
        dbProxy.use(db);
    }, 60_000);
    afterAll(async () => {
        await database?.close();
    });
    beforeEach(async () => {
        lib = await seedLibrary();
    });

    const find = (options: { limit: number; offset: number }) => findSimilarImages(lib.userId, [lib.vaultId], lib.source, options);

    it('lists only the owner’s visible images of the same model, nearest first, without the source', async () => {
        const result = await find({ limit: 10, offset: 0 });

        expect(result?.entries.map((entry) => entry.id)).toEqual(lib.near);
        expect(result?.total).toBe(4);
        expect(result?.entries[0]?.similarity).toBeCloseTo(0.9, 3);
    });

    it('pages without repeating or skipping an image, and keeps the total', async () => {
        const first = await find({ limit: 3, offset: 0 });
        const second = await find({ limit: 3, offset: 3 });

        expect([...first!.entries, ...second!.entries].map((entry) => entry.id)).toEqual(lib.near);
        expect(first?.total).toBe(4);
        expect(second?.total).toBe(4);
    });

    it('applies filters on top', async () => {
        const result = await findSimilarImages(lib.userId, [lib.vaultId], lib.source, { limit: 10, offset: 0, filters: parseQuery('near0') });

        // Free text is ignored: "similar" never turns into a keyword search.
        expect(result?.entries).toHaveLength(4);

        const folder = await seedFolder(db, lib.userId, 'trip');
        const deeper = await seedFolder(db, lib.userId, 'day one', { parent: await seedFolder(db, lib.userId, 'rome', { parent: folder }) });
        const inFolder = await seedDocument(db, { userId: lib.userId, name: 'trip.jpg', mime: 'image/jpeg', folderId: deeper.id });

        await embed(inFolder, 0.6);

        const filtered = await findSimilarImages(lib.userId, [lib.vaultId], lib.source, {
            limit: 10,
            offset: 0,
            filters: { ...parseQuery(''), scopeFolderId: folder.id },
        });

        expect(filtered?.entries.map((entry) => entry.id)).toEqual([inFolder]);
    });

    it('is null for a document that has no image embedding', async () => {
        const pdf = await seedDocument(db, { userId: lib.userId, name: 'plain.pdf' });

        expect(await findSimilarImages(lib.userId, [lib.vaultId], pdf, { limit: 10, offset: 0 })).toBeNull();
    });
});
