import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

// The config reads the environment as it is imported, so this file's own Redis starts, and sets it, just before.
const queueTest = vi.hoisted(() => ({}) as { env: QueueEnv });

vi.mock('../config/env', async (importOriginal) => {
    queueTest.env = await (await import('../testing/queue-env.js')).startQueueEnv();

    return importOriginal();
});

vi.mock('../db/kysely', async () => ({ db: (await import('../testing/db-proxy.js')).dbProxy.db }));

import { dbProxy } from '../testing/db-proxy.js';
import { useFixturePlaces } from '../testing/places-fixture';
import type { QueueEnv } from '../testing/queue-env.js';
import { seedDocument, seedUser } from '../testing/seed.js';
import { createTestDatabase, type TestDatabase } from '../testing/test-database.js';
import { describeDb } from '../testing/tool-world.js';
import { waitUntil } from '../testing/wait-until.js';

describeDb('the place backfill worker', () => {
    let database: TestDatabase;
    let remove: (() => void) | undefined;

    beforeAll(async () => {
        database = await createTestDatabase();
        dbProxy.use(database.db);
    }, 60_000);
    // The dataset is read once per module instance, so each test takes its own instance of the queue and worker modules.
    beforeEach(() => {
        vi.resetModules();
    });
    afterEach(() => {
        vi.unstubAllEnvs();
        remove?.();
        remove = undefined;
    });
    afterAll(async () => {
        await queueTest.env.stop();
        await database?.close();
    });

    it('queues nothing without a dataset', async () => {
        vi.stubEnv('PLACES_DATA_PATH', '');

        const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const queue = await import('../queues/places.queue.js');

        try {
            await queue.schedulePlaceBackfill();

            expect(await queue.getPlacesQueue().getJobCounts('waiting', 'active', 'delayed')).toMatchObject({ waiting: 0, active: 0, delayed: 0 });
        } finally {
            await queue.closePlacesQueue();
            warn.mockRestore();
        }
    });

    it('rewrites the stale places when it starts', async () => {
        remove = await useFixturePlaces();

        const queue = await import('../queues/places.queue.js');
        const { createPlacesWorker } = await import('./places.worker.js');
        const userId = await seedUser(database.db, 'owner');
        const id = await seedDocument(database.db, {
            userId,
            name: 'IMG_1.jpg',
            mime: 'image/jpeg',
            photo: { latitude: 60.2295, longitude: 24.9655, city: 'Kallio', country: 'Finland' },
        });
        const worker = createPlacesWorker();

        try {
            await waitUntil(async () => {
                const row = await database.db.selectFrom('photo_metadata').select('place').where('document_id', '=', id).executeTakeFirstOrThrow();
                expect(row.place).toBe('Oulunkylä, Helsinki');
                // The finished job is removed, so the next start queues it afresh.
                expect(await queue.getPlacesQueue().getJobCounts('waiting', 'active', 'delayed')).toMatchObject({ waiting: 0, active: 0, delayed: 0 });
            });
        } finally {
            await worker.close();
            await queue.closePlacesQueue();
        }
    }, 20_000);
});
