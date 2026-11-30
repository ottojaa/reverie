import { afterAll, beforeAll, expect, it, vi } from 'vitest';

// The config reads the environment as it is imported, so this file's own Redis starts, and sets it, just before.
const queueTest = vi.hoisted(() => ({}) as { env: QueueEnv });

vi.mock('../config/env', async (importOriginal) => {
    queueTest.env = await (await import('../testing/queue-env.js')).startQueueEnv();

    return importOriginal();
});

vi.mock('../db/kysely', async () => ({ db: (await import('../testing/db-proxy.js')).dbProxy.db }));

import { closeAllQueues, getPlacesQueue } from '../queues';
import { dbProxy } from '../testing/db-proxy.js';
import { useFixturePlaces } from '../testing/places-fixture';
import type { QueueEnv } from '../testing/queue-env.js';
import { seedDocument, seedUser } from '../testing/seed.js';
import { createTestDatabase, type TestDatabase } from '../testing/test-database.js';
import { describeDb } from '../testing/tool-world.js';
import { createPlacesWorker } from './places.worker';

describeDb('the place backfill worker', () => {
    let database: TestDatabase;
    let remove: () => void;

    beforeAll(async () => {
        database = await createTestDatabase();
        dbProxy.use(database.db);
    }, 60_000);
    afterAll(async () => {
        await closeAllQueues();
        await queueTest.env.stop();
        await database?.close();
        remove?.();
    });

    // First: the dataset is read once per process, and this test needs it unread and absent.
    it('queues nothing without a dataset', async () => {
        vi.resetModules();
        vi.stubEnv('PLACES_DATA_PATH', '');

        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const fresh = await import('../queues/places.queue.js');

        await fresh.schedulePlaceBackfill();

        expect(await fresh.getPlacesQueue().getJobCounts('waiting', 'active', 'delayed')).toMatchObject({ waiting: 0, active: 0, delayed: 0 });
        await fresh.closePlacesQueue();
        warn.mockRestore();
        vi.unstubAllEnvs();
    });

    it('rewrites the stale places when it starts', async () => {
        remove = await useFixturePlaces();

        const userId = await seedUser(database.db, 'owner');
        const id = await seedDocument(database.db, {
            userId,
            name: 'IMG_1.jpg',
            mime: 'image/jpeg',
            photo: { latitude: 60.2295, longitude: 24.9655, city: 'Kallio', country: 'Finland' },
        });
        const worker = createPlacesWorker();

        try {
            await vi.waitFor(
                async () => {
                    const row = await database.db.selectFrom('photo_metadata').select('place').where('document_id', '=', id).executeTakeFirstOrThrow();
                    expect(row.place).toBe('Oulunkylä, Helsinki');
                    // The finished job is removed, so the next start queues it afresh.
                    expect(await getPlacesQueue().getJobCounts('waiting', 'active', 'delayed')).toMatchObject({ waiting: 0, active: 0, delayed: 0 });
                },
                { timeout: 10_000, interval: 100 },
            );
        } finally {
            await worker.close();
        }
    }, 20_000);
});
