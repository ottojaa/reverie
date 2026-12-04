import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../db/kysely', async () => ({ db: (await import('../testing/db-proxy.js')).dbProxy.db }));

import type { Kysely } from 'kysely';
import type { Database } from '../db/schema';
import { toVectorLiteral } from '../embeddings/embedding.repository';
import { dbProxy } from '../testing/db-proxy.js';
import { createFakeMl, IMAGE_DIMENSIONS, IMAGE_MODEL, type FakeMl } from '../testing/fake-ml.js';
import { seedDocument, seedUser } from '../testing/seed.js';
import { createTestDatabase, type TestDatabase } from '../testing/test-database.js';
import { describeDb } from '../testing/tool-world.js';
import { parseQuery } from './query-parser';
import { HUB_BANK, toHubPenalty } from './semantic-hubs';
import { toCutoff } from './semantic-noise';
import { createSemanticSearch, type SemanticConfig } from './semantic-rank';

/** The shipped image defaults (config/env.ts). The text stream has no vectors here. */
const CONFIG: SemanticConfig = {
    text: { minSimilarity: 0.35, marginZ: 0.5 },
    image: { minSimilarity: 0.06, marginZ: 0.4 },
    hubs: { minExcess: 0.015, strength: 1, waitMs: 1_000 },
    topK: 100,
    breakerMs: 60_000,
};
const UNCORRECTED: SemanticConfig = { ...CONFIG, hubs: { ...CONFIG.hubs, strength: 0 } };

/** The axis every bank text sits on, so an image's component there is its usual similarity to text. */
const BANK_AXIS = 100;

describe('hub penalty', () => {
    const rule = { minExcess: 0.015, strength: 1 };

    it('takes the whole excess off an image well above the library’s usual similarity, and nothing off the others', () => {
        expect(toHubPenalty(rule, 0.06, 0.02)).toBeCloseTo(0.04);
        expect(toHubPenalty(rule, 0.034, 0.02)).toBe(0);
        expect(toHubPenalty(rule, -0.05, 0.02)).toBe(0);
        expect(toHubPenalty({ ...rule, strength: 1.5 }, 0.06, 0.02)).toBeCloseTo(0.06);
        expect(toHubPenalty({ ...rule, strength: 0 }, 0.06, 0.02)).toBe(0);
    });

    it('has a bank of distinct texts that fits one reverie-ml request', () => {
        expect(new Set(HUB_BANK).size).toBe(64);
        expect(HUB_BANK).toHaveLength(64);
    });
});

describeDb('image meaning search', () => {
    let database: TestDatabase;
    let db: Kysely<Database>;

    beforeAll(async () => {
        database = await createTestDatabase();
        db = database.db;
        dbProxy.use(db);
    }, 60_000);
    afterAll(async () => {
        await database?.close();
    });

    /** What OCR read in H: a lone character, however much space surrounds it. */
    const STRAY_TEXT = '7' + '\n   '.repeat(20);
    const RECEIPT_TEXT = 'SYNTHETIC SHOP\nTOTAL 12,34 EUR\nTHANK YOU';

    /** An image with the given cosine on each axis; the rest of its length sits on an axis nothing asks about. */
    async function addImage(userId: string, name: string, cosines: Record<number, number>, ocrText?: string) {
        const vector = Array.from({ length: IMAGE_DIMENSIONS }, (_, axis) => cosines[axis] ?? 0);

        vector[IMAGE_DIMENSIONS - 1] = Math.sqrt(1 - vector.reduce((sum, value) => sum + value * value, 0));

        const documentId = await seedDocument(db, { userId, name, mime: 'image/jpeg', ocrText });

        await db
            .insertInto('document_image_embeddings')
            .values({
                document_id: documentId,
                content_hash: 'h',
                model: IMAGE_MODEL.name,
                model_version: IMAGE_MODEL.revision,
                embedding: toVectorLiteral(vector),
            })
            .execute();

        return documentId;
    }

    /** A fake reverie-ml whose bank texts sit on `BANK_AXIS` and whose queries each sit on the axis given. */
    function toMl(queries: Record<string, number>): FakeMl {
        const ml = createFakeMl();

        for (const text of HUB_BANK) ml.setImageTextVector(text, axisVector(BANK_AXIS));

        for (const [text, axis] of Object.entries(queries)) ml.setImageTextVector(text, axisVector(axis));

        return ml;
    }

    const axisVector = (axis: number) => Array.from({ length: IMAGE_DIMENSIONS }, (_, i) => (i === axis ? 1 : 0));

    const find = async (search: ReturnType<typeof createSemanticSearch>, userId: string, query: string) =>
        (await search.load(parseQuery(query), { userId, privateFolderIds: [] })).image;

    describe('a 14-image library whose noise sits above the absolute floor for one query', () => {
        // Per query, the similarities of the 13 ordinary images and then of H, the image that comes up for everything.
        const LIBRARY: Record<string, number[]> = {
            lunamux: [-0.004, 0.003, 0.009, 0.012, 0.015, 0.019, 0.021, 0.023, 0.027, 0.03, 0.032, 0.04, 0.053, 0.085],
            'donald duck': [-0.019, -0.013, -0.009, -0.006, -0.005, -0.002, 0, 0.002, 0.006, 0.007, 0.009, 0.012, 0.017, 0.038],
            kuitit: [0.035, 0.043, 0.048, 0.052, 0.053, 0.058, 0.0665, 0.0695, 0.0705, 0.0715, 0.0725, 0.0735, 0.075, 0.117],
        };
        const USUAL = [0.012, 0.014, 0.016, 0.018, 0.019, 0.02, 0.02, 0.021, 0.022, 0.024, 0.026, 0.028, 0.03, 0.06];
        let userId: string;
        let hub: string;
        let ml: FakeMl;

        beforeAll(async () => {
            userId = await seedUser(db, 'fourteen');
            ml = toMl(Object.fromEntries(Object.keys(LIBRARY).map((query, axis) => [query, axis + 1])));

            const ids: string[] = [];

            for (const [i, usual] of USUAL.entries()) {
                const cosines = Object.fromEntries(Object.values(LIBRARY).map((column, axis) => [axis + 1, column[i]!]));

                const ocrText = i === USUAL.length - 1 ? STRAY_TEXT : undefined;

                ids.push(await addImage(userId, `image-${i}.jpg`, { ...cosines, [BANK_AXIS]: usual }, ocrText));
            }

            hub = ids.at(-1)!;
        }, 60_000);

        it('keeps no image sitting in a query’s noise, though the noise is above the absolute floor', async () => {
            const search = createSemanticSearch(ml, UNCORRECTED);
            const probe = await search.probe(parseQuery('kuitit'), { userId, privateFolderIds: [] });

            expect(probe!.image.noise!.median).toBeCloseTo(0.068, 3);
            expect(probe!.image.noise!.sigma).toBeCloseTo(0.015, 3);
            // Only H stands out; the seven ordinary images between the floor and the cutoff do not.
            expect(await find(search, userId, 'kuitit')).toEqual([hub]);
        });

        it('drops the image that comes up for everything', async () => {
            const search = createSemanticSearch(ml, CONFIG);

            for (const query of Object.keys(LIBRARY)) expect(await find(search, userId, query), query).toEqual([]);
        });

        it('shows what it judged each hit by', async () => {
            const found = await createSemanticSearch(ml, CONFIG).probe(parseQuery('lunamux'), { userId, privateFolderIds: [] });
            const judged = found!.image.hits.find((hit) => hit.id === hub)!;

            expect(found!.image.noise!.usualMedian).toBeCloseTo(0.0205, 4);
            expect(judged.similarity).toBeCloseTo(0.085, 4);
            expect(judged.hub!.usual).toBeCloseTo(0.06, 4);
            expect(judged.hub!.penalty).toBeCloseTo(0.0395, 4);
            // Ordered by what is left: 0.0455 puts H behind the 0.053 image.
            expect(found!.image.hits[1]!.id).toBe(hub);
        });
    });

    /** `size` ordinary images around the similarity two queries typically get, none of them a hub. */
    async function addOrdinary(userId: string, size: number) {
        for (let i = 0; i < size; i++) {
            const spread = (i / (size - 1) - 0.5) * 0.03;

            const cosines = { 1: 0.03 + spread, 2: 0.03 - spread, 3: 0.068 + (spread * 4) / 3, [BANK_AXIS]: 0.02 + spread / 3 };

            await addImage(userId, `ordinary-${i}.jpg`, cosines);
        }
    }

    describe.each([14, 60])('in a library of %i images', (size) => {
        let userId: string;
        let match: string;
        let hub: string;
        let receipt: string;
        let ml: FakeMl;

        beforeAll(async () => {
            userId = await seedUser(db, 'library-' + size);
            ml = toMl({ harbour: 1, receipts: 2, kuitti: 3 });
            await addOrdinary(userId, size - 3);
            // As far above the usual similarity as the hub, but a picture of text.
            receipt = await addImage(userId, 'receipt.jpg', { 3: 0.137, [BANK_AXIS]: 0.06 }, RECEIPT_TEXT);
            match = await addImage(userId, 'boats.jpg', { 1: 0.12, 2: 0.03, [BANK_AXIS]: 0.021 });
            // Close to anything asked, and closest of all to "receipts".
            hub = await addImage(userId, 'blank.jpg', { 1: 0.085, 2: 0.16, [BANK_AXIS]: 0.06 }, STRAY_TEXT);
        }, 60_000);

        it('keeps a real match, and a hub only for the query it is genuinely closest to', async () => {
            const search = createSemanticSearch(ml, CONFIG);

            expect(await find(search, userId, 'harbour')).toEqual([match]);
            expect(await find(search, userId, 'receipts')).toEqual([hub]);
            // Uncorrected, the hub comes up for both.
            expect(await find(createSemanticSearch(ml, UNCORRECTED), userId, 'harbour')).toEqual([match, hub]);
        });

        it('takes nothing off a picture of text, whose real match would not survive it', async () => {
            const search = createSemanticSearch(ml, CONFIG);
            const probe = await search.probe(parseQuery('kuitti'), { userId, privateFolderIds: [] });
            const judged = probe!.image.hits.find((hit) => hit.id === receipt)!;

            expect(judged.hub).toMatchObject({ hasText: true, penalty: 0 });
            expect(judged.hub!.usual).toBeCloseTo(0.06, 4);
            // Less the excess it would sit below the cutoff.
            expect(judged.similarity - toHubPenalty(CONFIG.hubs, judged.hub!.usual, probe!.image.noise!.usualMedian!)).toBeLessThan(
                probe!.image.cutoff.similarity,
            );
            expect(await find(search, userId, 'kuitti')).toEqual([receipt]);
        });
    });

    it('changes nothing in a library of 50 or more without hubs', async () => {
        const userId = await seedUser(db, 'no-hubs');
        const ml = toMl({ harbour: 1 });

        await addOrdinary(userId, 60);

        const near = await addImage(userId, 'near.jpg', { 1: 0.17, [BANK_AXIS]: 0.03 });
        const far = await addImage(userId, 'far.jpg', { 1: 0.1, [BANK_AXIS]: 0.01 });
        const probe = await createSemanticSearch(ml, CONFIG).probe(parseQuery('harbour'), { userId, privateFolderIds: [] });

        expect(probe!.image.hits.map((hit) => hit.hub!.penalty)).toEqual(probe!.image.hits.map(() => 0));
        // The cutoff is the one the 50-sample rule gives, and the matches are the uncorrected ones.
        expect(probe!.image.cutoff).toEqual(toCutoff(CONFIG.image, probe!.image.noise));
        expect(await find(createSemanticSearch(ml, CONFIG), userId, 'harbour')).toEqual([near, far]);
        expect(await find(createSemanticSearch(ml, UNCORRECTED), userId, 'harbour')).toEqual([near, far]);
    });

    describe('without the hub bank', () => {
        let userId: string;
        let hub: string;

        beforeAll(async () => {
            userId = await seedUser(db, 'bankless');
            await addOrdinary(userId, 12);
            hub = await addImage(userId, 'blank.jpg', { 1: 0.085, 2: 0.085, [BANK_AXIS]: 0.06 });
        }, 60_000);

        const queries = { harbour: 1, receipts: 2 };

        it('asks for the bank once, after the query, and keeps it', async () => {
            const ml = toMl(queries);
            const search = createSemanticSearch(ml, CONFIG);

            await find(search, userId, 'harbour');
            await find(search, userId, 'receipts');

            expect(ml.imageTextCalls).toEqual([['harbour'], [...HUB_BANK], ['receipts']]);
        });

        it('answers uncorrected while the bank is slow, and corrected once it is there', async () => {
            const real = toMl({});

            let openBank = () => {};

            const bankOpen = new Promise<void>((resolve) => (openBank = resolve));
            // The bank answers only when the test lets it, so the 10 ms deadline always passes first, whatever the machine is doing.
            const bank: FakeMl = {
                ...real,
                embedImageTexts: async (texts) => {
                    await bankOpen;

                    return real.embedImageTexts(texts);
                },
            };
            const search = createSemanticSearch(toMl(queries), { ...CONFIG, hubs: { ...CONFIG.hubs, waitMs: 10 } }, Date.now, bank);

            expect(await find(search, userId, 'harbour')).toEqual([hub]);

            // The probe waits as long as it is told to, on the request already under way.
            const probing = search.probe(parseQuery('harbour'), { userId, privateFolderIds: [] }, 2_000);

            openBank();

            const probe = await probing;

            expect(probe!.image.noise!.usualMedian).toBeDefined();
            expect(await find(search, userId, 'harbour')).toEqual([]);
            expect(real.imageTextCalls).toHaveLength(1);
        });

        it.each([
            ['is down', (bank: FakeMl) => bank.setDown(true), (bank: FakeMl) => bank.setDown(false)],
            ['serves another model', (bank: FakeMl) => bank.setImageRevision('rev-2'), (bank: FakeMl) => bank.setImageRevision(IMAGE_MODEL.revision)],
        ])('keeps meaning search on when reverie-ml %s for the bank, and asks again after a pause', async (_label, breakBank, repair) => {
            let clock = 0;
            const bank = toMl({});
            const search = createSemanticSearch(toMl(queries), CONFIG, () => clock, bank);

            breakBank(bank);

            expect(await find(search, userId, 'harbour')).toEqual([hub]);

            repair(bank);
            clock = CONFIG.breakerMs - 1;

            expect(await find(search, userId, 'harbour')).toEqual([hub]);

            clock = CONFIG.breakerMs;

            expect(await find(search, userId, 'harbour')).toEqual([]);
        });
    });
});
