import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';

// The config reads the environment as it is imported, so this file's own Redis starts, and sets it, just before.
const queueTest = vi.hoisted(() => ({}) as { env: QueueEnv });

vi.mock('../config/env', async (importOriginal) => {
    queueTest.env = await (await import('../testing/queue-env.js')).startQueueEnv();

    return importOriginal();
});

vi.mock('../db/kysely', async () => ({ db: (await import('../testing/db-proxy.js')).dbProxy.db }));

import type { ProcessingLane } from '@reverie/shared';
import type { Queue, Worker } from 'bullmq';
import type { Kysely } from 'kysely';
import sharp from 'sharp';
import type { Database, JobType } from '../db/schema';
import { addOcrJob, addThumbnailJob, closeAllQueues, getBackgroundOcrQueue, getBackgroundThumbnailQueue } from '../queues';
import { dbProxy } from '../testing/db-proxy.js';
import type { QueueEnv } from '../testing/queue-env.js';
import { seedDocument, seedUser } from '../testing/seed.js';
import { createTestDatabase, type TestDatabase } from '../testing/test-database.js';
import { describeDb } from '../testing/tool-world.js';
import { waitUntil } from '../testing/wait-until.js';
import { createBackgroundOcrWorker, createOcrWorker } from './ocr.worker';
import { createBackgroundThumbnailWorker, createThumbnailWorker } from './thumbnail.worker';

interface Lane {
    step: string;
    jobType: JobType;
    /** A file the real processor finishes without an OCR engine or ffmpeg. */
    mime: string;
    add: typeof addOcrJob | typeof addThumbnailJob;
    backgroundQueue: () => Queue;
    startNormalWorker: () => Worker;
    startBackgroundWorker: () => Worker;
}

const LANES: Lane[] = [
    {
        step: 'OCR',
        jobType: 'ocr',
        mime: 'application/zip',
        add: addOcrJob,
        backgroundQueue: getBackgroundOcrQueue,
        startNormalWorker: createOcrWorker,
        startBackgroundWorker: createBackgroundOcrWorker,
    },
    {
        step: 'thumbnail',
        jobType: 'thumbnail',
        mime: 'image/jpeg',
        add: addThumbnailJob,
        backgroundQueue: getBackgroundThumbnailQueue,
        startNormalWorker: createThumbnailWorker,
        startBackgroundWorker: createBackgroundThumbnailWorker,
    },
];

/** `HOLD_MS` of `background-hold.ts`: how long a held worker waits before it looks at the normal queue again. */
const HOLD_MS = 2000;
/** Redis counts the hold in whole milliseconds and the worker's own timer may fire a little early. */
const HOLD_SLACK_MS = 250;

/** The real OCR and thumbnail workers of both lanes on a real Redis. */
describeDb('background OCR and thumbnail lanes', () => {
    let database: TestDatabase;
    let db: Kysely<Database>;
    let userId: string;
    const workers: Worker[] = [];

    beforeAll(async () => {
        database = await createTestDatabase();
        dbProxy.use(database.db);
        db = database.db;
        userId = await seedUser(db, 'owner');
        await mkdir(queueTest.env.storageRoot, { recursive: true });
        const raw = { width: 8, height: 8, channels: 3 as const, background: '#808080' };
        await writeFile(join(queueTest.env.storageRoot, 'photo.jpg'), await sharp({ create: raw }).jpeg().toBuffer());
    }, 60_000);
    afterAll(async () => {
        await Promise.all(workers.map((worker) => worker.close()));
        await closeAllQueues();
        await database?.close();
        await queueTest.env.stop();
    });

    async function queueJob(lane: Lane, processingLane: ProcessingLane): Promise<string> {
        const documentId = await seedDocument(db, { userId, name: randomUUID(), mime: lane.mime });

        await db.updateTable('documents').set({ processing_lane: processingLane }).where('id', '=', documentId).execute();
        const { id } = await db
            .insertInto('processing_jobs')
            .values({ user_id: userId, job_type: lane.jobType, target_type: 'document', target_id: documentId, status: 'pending' })
            .returning('id')
            .executeTakeFirstOrThrow();
        await lane.add({ documentId, userId, filePath: 'photo.jpg' }, id);

        return id;
    }

    const jobRow = (jobId: string) =>
        db.selectFrom('processing_jobs').select(['status', 'attempts', 'started_at', 'completed_at']).where('id', '=', jobId).executeTakeFirstOrThrow();

    const waitForCompletion = (jobId: string) => waitUntil(async () => expect((await jobRow(jobId)).status).toBe('complete'));

    it.each(LANES)(
        '$step: starts no background job while a normal one has not finished, and runs it afterwards',
        async (lane) => {
            const background = await queueJob(lane, 'background');
            // No normal worker yet, so this one stays waiting.
            const normal = await queueJob(lane, 'normal');
            const held = lane.startBackgroundWorker();
            const pickedAt: number[] = [];
            let failures = 0;
            held.on('active', () => pickedAt.push(performance.now()));
            held.on('failed', () => failures++);
            workers.push(held);

            // The held worker has looked at the job twice and put it back both times. How many times it looks is not asserted:
            // that depends on how long the wait lasts. The gap between two looks only grows on a slow machine, so a lower
            // bound is steady, and it shows the worker waits for the hold rather than spinning.
            await waitUntil(() => expect(pickedAt.length).toBeGreaterThanOrEqual(2));

            expect(pickedAt[1]! - pickedAt[0]!).toBeGreaterThanOrEqual(HOLD_MS - HOLD_SLACK_MS);
            expect(failures).toBe(0);
            expect(await jobRow(background)).toMatchObject({ status: 'pending', attempts: 0, started_at: null });
            expect((await lane.backgroundQueue().getJob(background))?.attemptsMade).toBe(0);

            workers.push(lane.startNormalWorker());
            await waitForCompletion(background);

            const [first, second] = [await jobRow(normal), await jobRow(background)];
            expect(first.status).toBe('complete');
            expect(second.started_at!.getTime()).toBeGreaterThanOrEqual(first.completed_at!.getTime());
            expect(second.attempts).toBe(0);
        },
        30_000,
    );
});
