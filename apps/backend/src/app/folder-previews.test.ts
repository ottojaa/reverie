import sensible from '@fastify/sensible';
import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

vi.mock('../db/kysely', async () => ({ db: (await import('../testing/db-proxy.js')).dbProxy.db }));
vi.mock('../config/env.js', () => ({ env: { JWT_SECRET: 's'.repeat(32), JWT_ACCESS_EXPIRES: '15m', NODE_ENV: 'test', TRASH_RETENTION_DAYS: 30 } }));
vi.mock('../queues/llm.queue', () => ({ addLlmJob: vi.fn() }));
vi.mock('../queues/ocr.queue', () => ({ addOcrJob: vi.fn() }));
vi.mock('../queues/trim.queue', () => ({ addTrimJob: vi.fn() }));
vi.mock('../services/storage.service', async (importOriginal) => ({
    ...(await importOriginal<typeof import('../services/storage.service')>()),
    getStorageService: () => ({ getFileUrl: async (path: string) => 'https://files.test/signed' + path }),
}));

import { seedDocument, seedFolder, seedUser } from '../testing/seed.js';
import { describeDb, useWorld } from '../testing/tool-world.js';
import authPlugin from './plugins/auth.js';
import errorHandler from './plugins/error-handler.js';
import foldersRoute from './routes/folders.route.js';

const MISSING = '00000000-0000-4000-8000-000000000000';
const day = (n: number) => new Date(Date.UTC(2026, 0, n, 12));

interface Previews {
    previews: Record<string, Array<{ document_id: string; thumbnail_blurhash: string | null; thumbnail_url: string }>>;
}

describeDb('GET /folders/previews', () => {
    const ctx = useWorld();
    let app: FastifyInstance;
    let dora: string;
    const ids: Record<string, string> = {};

    /** The previews as dora sees them, with the given private folders opened (the vault_session cookie carries the open locks). */
    async function previews(asked: string[], openLocks: string[] = []): Promise<Previews> {
        const vault = app.jwt.sign({ sub: dora, scope: 'vault', locks: openLocks } as never);
        const response = await app.inject({
            method: 'GET',
            url: '/folders/previews?ids=' + asked.join(','),
            headers: { authorization: 'Bearer ' + app.jwt.sign({ sub: dora, email: 'x@example.test' } as never), cookie: 'vault_session=' + vault },
        });

        expect(response.statusCode).toBe(200);

        return JSON.parse(response.body) as Previews;
    }

    const documentIds = (previews: Previews, folder: string) => previews.previews[folder]?.map((picture) => picture.document_id);

    beforeAll(async () => {
        app = Fastify();
        app.setValidatorCompiler(validatorCompiler);
        app.setSerializerCompiler(serializerCompiler);
        await app.register(sensible);
        await app.register(authPlugin);
        await app.register(errorHandler);
        await app.register(foldersRoute);
        await app.ready();

        const { db } = ctx.world();

        dora = await seedUser(db, 'dora-previews');

        const trips = await seedFolder(db, dora, 'Trips');
        const rome = await seedFolder(db, dora, 'Rome', { parent: trips });
        const deep = await seedFolder(db, dora, 'Deep', { parent: trips });
        const deeper = await seedFolder(db, dora, 'Deeper', { parent: deep });
        const docsOnly = await seedFolder(db, dora, 'Paperwork');
        const emptyFolder = await seedFolder(db, dora, 'Empty');
        // A private folder inside a plain one, with a folder under it, and a private folder at the top.
        const diary = await seedFolder(db, dora, 'Diary', { parent: trips, isPrivate: true });
        const pages = await seedFolder(db, dora, 'Pages', { parent: diary });
        const vault = await seedFolder(db, dora, 'Vault', { isPrivate: true });
        const trashedFolder = await seedFolder(db, dora, 'Trashed', { deleted: true });
        const picture = (name: string, folderId: string, extra: Partial<Parameters<typeof seedDocument>[1]> = {}) =>
            seedDocument(db, {
                userId: dora,
                name,
                folderId,
                mime: 'image/jpeg',
                blurhash: 'LKO2?U%2Tw=w',
                thumbnailPaths: { sm: '/thumbs/' + name + '-sm.jpg', md: '/thumbs/' + name + '-md.jpg', lg: '/thumbs/' + name + '-lg.jpg' },
                ...extra,
            });

        Object.assign(ids, { trips: trips.id, rome: rome.id, deep: deep.id, deeper: deeper.id, docsOnly: docsOnly.id, empty: emptyFolder.id });
        Object.assign(ids, { diary: diary.id, pages: pages.id, vault: vault.id, trashedFolder: trashedFolder.id });
        ids.r1 = await picture('r1.jpg', rome.id, { createdAt: day(1) });
        ids.r2 = await picture('r2.jpg', rome.id, { createdAt: day(2) });
        ids.r3 = await picture('r3.jpg', rome.id, { createdAt: day(3) });
        ids.r4 = await picture('r4.jpg', rome.id, { createdAt: day(4) });
        ids.r5 = await picture('r5.jpg', rome.id, { createdAt: day(5) });
        ids.video = await picture('clip.mp4', rome.id, { createdAt: day(6), mime: 'video/mp4' });
        ids.trashedPicture = await picture('gone.jpg', rome.id, { createdAt: day(20), deleted: true });
        ids.noThumbnail = await picture('pending.jpg', rome.id, { createdAt: day(21), thumbnailPaths: null });
        ids.pdf = await seedDocument(db, { userId: dora, name: 'notes.pdf', folderId: rome.id, createdAt: day(22) });
        ids.deeperPicture = await picture('down.jpg', deeper.id, { createdAt: day(7) });
        ids.paper = await seedDocument(db, { userId: dora, name: 'bill.pdf', folderId: docsOnly.id });
        ids.diaryPicture = await picture('diary.jpg', diary.id, { createdAt: day(30) });
        ids.pagesPicture = await picture('page.jpg', pages.id, { createdAt: day(31) });
        ids.vaultPicture = await picture('secret.jpg', vault.id, { createdAt: day(32) });
        ids.inTrashedFolder = await picture('stale.jpg', trashedFolder.id, { createdAt: day(33) });
    });
    afterAll(() => app.close());

    it('returns the four newest pictures of a folder, newest first, with the small thumbnail', async () => {
        const result = await previews([ids.rome as string]);

        expect(documentIds(result, ids.rome as string)).toEqual([ids.video, ids.r5, ids.r4, ids.r3]);
        expect(result.previews[ids.rome as string]?.[1]).toEqual({
            document_id: ids.r5,
            thumbnail_blurhash: 'LKO2?U%2Tw=w',
            thumbnail_url: 'https://files.test/signed/thumbs/r5.jpg-sm.jpg',
        });
    });

    it('takes pictures from the folders inside a folder, however deep, and merges them with its own newest first', async () => {
        const result = await previews([ids.trips as string]);

        expect(documentIds(result, ids.trips as string)).toEqual([ids.deeperPicture, ids.video, ids.r5, ids.r4]);
        expect(documentIds(await previews([ids.deep as string]), ids.deep as string)).toEqual([ids.deeperPicture]);
    });

    it('answers one request about several folders, an entry for each', async () => {
        const result = await previews([ids.rome as string, ids.deep as string, ids.docsOnly as string, ids.empty as string]);

        expect(Object.keys(result.previews).sort()).toEqual([ids.rome, ids.deep, ids.docsOnly, ids.empty].sort());
        expect(result.previews[ids.docsOnly as string]).toEqual([]);
        expect(result.previews[ids.empty as string]).toEqual([]);
    });

    it('leaves out trashed pictures, pictures without a thumbnail, and files that are not pictures', async () => {
        const all = Object.values((await previews([ids.rome as string, ids.trips as string])).previews).flat();
        const returned = all.map((picture) => picture.document_id);

        for (const left of [ids.trashedPicture, ids.noThumbnail, ids.pdf]) expect(returned).not.toContain(left);
    });

    it.each([false, true])('never returns a picture of a private folder, for its own id or an ancestor (private folders open: %s)', async (open) => {
        const asked = [ids.diary, ids.pages, ids.vault, ids.trips, ids.rome, ids.deep].map(String);
        const result = await previews(asked, open ? [ids.diary as string, ids.vault as string] : []);
        const returned = Object.values(result.previews)
            .flat()
            .map((picture) => picture.document_id);

        for (const secret of [ids.diaryPicture, ids.pagesPicture, ids.vaultPicture]) expect(returned).not.toContain(secret);

        for (const folder of [ids.diary, ids.pages, ids.vault]) expect(result.previews[folder as string]).toEqual([]);
    });

    it('returns nothing for a folder in the trash, for an unknown id, and nothing from inside a trashed folder', async () => {
        const result = await previews([ids.trashedFolder as string, MISSING]);

        expect(result.previews[ids.trashedFolder as string]).toEqual([]);
        expect(result.previews[MISSING]).toEqual([]);
    });

    it('does not answer for another user’s folder', async () => {
        const { db } = ctx.world();
        const eve = await seedUser(db, 'eve-previews');
        const response = await app.inject({
            method: 'GET',
            url: '/folders/previews?ids=' + ids.rome,
            headers: { authorization: 'Bearer ' + app.jwt.sign({ sub: eve, email: 'e@example.test' } as never) },
        });

        expect(JSON.parse(response.body)).toEqual({ previews: { [ids.rome as string]: [] } });
    });

    it.each([
        ['no ids', ''],
        ['a bad id', 'nope'],
        ['too many ids', Array.from({ length: 61 }, () => MISSING).join(',')],
    ])('rejects %s', async (_, value) => {
        const response = await app.inject({
            method: 'GET',
            url: '/folders/previews?ids=' + value,
            headers: { authorization: 'Bearer ' + app.jwt.sign({ sub: dora, email: 'x@example.test' } as never) },
        });

        expect(response.statusCode).toBe(400);
    });
});
