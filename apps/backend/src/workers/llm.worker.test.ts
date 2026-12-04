import { afterAll, beforeAll, expect, it, vi } from 'vitest';

// The config reads the environment as it is imported, so this file's own Redis starts, and sets it, just before.
const queueTest = vi.hoisted(() => ({}) as { env: QueueEnv });
/** The summaries now running, releases for each in the order they started, and whether one started beside another of its document. */
const llm = vi.hoisted(() => ({ running: [] as string[], releases: [] as (() => void)[], overlapped: false }));

vi.mock('../config/env', async (importOriginal) => {
    queueTest.env = await (await import('../testing/queue-env.js')).startQueueEnv();

    return importOriginal();
});
vi.mock('../db/kysely', async () => ({ db: (await import('../testing/db-proxy.js')).dbProxy.db }));
vi.mock('../llm/llm.service', () => ({
    processDocument: async (documentId: string) => {
        if (llm.running.includes(documentId)) llm.overlapped = true;

        llm.running.push(documentId);
        await new Promise<void>((resolve) => llm.releases.push(resolve));
        llm.running.splice(llm.running.indexOf(documentId), 1);

        return { success: true, skipped: false };
    },
}));

import type { Worker } from 'bullmq';
import { closeAllQueues } from '../queues';
import { addLlmJob, getLlmQueue } from '../queues/llm.queue';
import { dbProxy } from '../testing/db-proxy.js';
import type { QueueEnv } from '../testing/queue-env.js';
import { seedDocument, seedUser } from '../testing/seed.js';
import { createTestDatabase, type TestDatabase } from '../testing/test-database.js';
import { describeDb } from '../testing/tool-world.js';
import { waitUntil } from '../testing/wait-until.js';
import { createLlmWorker } from './llm.worker';

describeDb('the LLM worker', () => {
    let database: TestDatabase;
    let userId: string;
    let worker: Worker;

    beforeAll(async () => {
        database = await createTestDatabase();
        dbProxy.use(database.db);
        userId = await seedUser(database.db, 'owner');
        worker = createLlmWorker();
    }, 60_000);
    afterAll(async () => {
        await worker?.close();
        await closeAllQueues();
        await database?.close();
        await queueTest.env.stop();
    });

    async function queueSummary(documentId: string): Promise<void> {
        const job = await database.db
            .insertInto('processing_jobs')
            .values({ user_id: userId, job_type: 'llm_summary', target_type: 'document', target_id: documentId, status: 'pending' })
            .returning('id')
            .executeTakeFirstOrThrow();

        await addLlmJob({ documentId, userId, type: 'text_summary' }, job.id);
    }

    it('runs the jobs of different documents side by side, and those of one document one at a time', async () => {
        const [twice, other] = [
            await seedDocument(database.db, { userId, name: 'twice.txt', ocrText: 'words' }),
            await seedDocument(database.db, { userId, name: 'other.txt', ocrText: 'words' }),
        ];

        await queueSummary(twice);
        await queueSummary(twice);
        await queueSummary(other);
        await waitUntil(() => expect([...llm.running].sort()).toEqual([twice, other].sort()));
        // The worker has taken all three jobs (its concurrency is three), so the second job of the document has been given its
        // chance to start: if it is not running, it is waiting its turn.
        await waitUntil(async () => expect(await getLlmQueue().getActiveCount()).toBe(3));

        expect(llm.running).toHaveLength(2);
        llm.releases.splice(0).forEach((release) => release());
        await waitUntil(() => expect(llm.running).toEqual([twice]));
        llm.releases.splice(0).forEach((release) => release());
        await waitUntil(async () => {
            const jobs = await database.db.selectFrom('processing_jobs').select('status').execute();

            expect(jobs.map((job) => job.status)).toEqual(['complete', 'complete', 'complete']);
        });

        // Every job has finished, so any job that had started beside another of its document would have been seen.
        expect(llm.overlapped).toBe(false);
    }, 30_000);
});
