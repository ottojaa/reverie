import { beforeAll, expect, it, vi } from 'vitest';

vi.mock('../db/kysely', async () => ({ db: (await import('../testing/db-proxy.js')).dbProxy.db }));
vi.mock('../config/env', async () => ({ env: (await import('../testing/upload-env.js')).testEnv }));
vi.mock('../services/storage.service', () => ({ getStorageService: () => ({ getFileUrl: async () => 'signed' }) }));

import { serializeDocument } from '../services/document-serializer';
import { seedDocument } from '../testing/seed';
import { describeDb, run, useWorld } from '../testing/tool-world';

/** What the detail response and the read tools say about a photo whose position is older than the photo. */
describeDb('a photo with an old GPS position', () => {
    const ctx = useWorld();
    const photos = { stale: '', fresh: '', untimed: '', unzoned: '' };
    // 21:47:26 on the camera clock in +02:00, which is 19:47:26 UTC.
    const takenAt = new Date('2026-11-27T21:47:26Z');
    const staleFix = new Date('2026-11-27T15:23:34Z');

    beforeAll(async () => {
        const { db, alice } = ctx.world();
        const seed = (name: string, gpsAt: Date | null, takenAtOffset: string | null = '+02:00') =>
            seedDocument(db, {
                userId: alice,
                name,
                mime: 'image/jpeg',
                tags: ['gps-test'],
                photo: {
                    takenAt,
                    takenAtOffset,
                    gpsAt,
                    latitude: 60.1699,
                    longitude: 24.9384,
                    district: 'Sample district',
                    city: 'Helsinki',
                    country: 'Finland',
                },
            });

        photos.stale = await seed('stale.jpg', staleFix);
        photos.fresh = await seed('fresh.jpg', new Date('2026-11-27T19:37:26Z'));
        photos.untimed = await seed('untimed.jpg', null);
        photos.unzoned = await seed('unzoned.jpg', staleFix, null);
    });

    async function serialize(id: string) {
        const { db } = ctx.world();
        const doc = await db.selectFrom('documents').selectAll().where('id', '=', id).executeTakeFirstOrThrow();
        const photo = await db.selectFrom('photo_metadata').selectAll().where('document_id', '=', id).executeTakeFirstOrThrow();

        return serializeDocument(doc, { isPrivate: () => false } as never, null, photo);
    }

    const getDocument = (id: string) => run(ctx.world().alice, 'get_document', { document_id: id });

    it('gives the age in the detail response when it can be told', async () => {
        const ages = await Promise.all(
            [photos.stale, photos.fresh, photos.untimed, photos.unzoned].map(async (id) => (await serialize(id)).photo_metadata?.position_age_seconds),
        );

        expect(ages).toEqual([15_832, 600, null, null]);
    });

    it('get_document keeps the place and says when the position was fixed', async () => {
        const out = await getDocument(photos.stale);

        expect(out).toMatchObject({ place: 'Sample district, Helsinki', position_note: 'Position from 17:23 — 4 h before the photo' });
        expect(out).not.toHaveProperty('position_age');
    });

    it('get_document says nothing extra for a recent fix, an unknown fix time or an unknown zone', async () => {
        for (const id of [photos.fresh, photos.untimed, photos.unzoned]) {
            const out = await getDocument(id);

            expect(out.place).toBe('Sample district, Helsinki');
            expect(out).not.toHaveProperty('position_note');
            expect(out).not.toHaveProperty('position_age');
        }
    });

    it('rows mark only the photo whose position is old', async () => {
        const searched = await run(ctx.world().alice, 'search_documents', { tags: ['gps-test'] });
        const listed = await run(ctx.world().alice, 'list_folder_contents', {});

        for (const found of [searched.rows, listed.documents]) {
            const rows = (found as { id: string; position_age?: string }[]).filter((row) => Object.values(photos).includes(row.id));

            expect(rows).toHaveLength(4);
            expect(rows.filter((row) => 'position_age' in row)).toEqual([expect.objectContaining({ id: photos.stale, position_age: '4 h before' })]);
        }
    });
});
