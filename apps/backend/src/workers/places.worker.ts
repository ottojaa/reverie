import { Worker } from 'bullmq';
import { db } from '../db/kysely';
import { backfillPlaces } from '../places/backfill';
import { schedulePlaceBackfill, type PlaceBackfillData } from '../queues/places.queue';
import { QUEUE_NAMES } from '../queues/queue.config';
import { getRedisConnectionOptions } from '../queues/redis';
import { createWorkerLogger } from './worker.utils';

const logger = createWorkerLogger('Places');

/**
 * Names the stored coordinates again after the place dataset changes. Not tracked in processing_jobs because it has no
 * document or user to attach to.
 */
export function createPlacesWorker(): Worker<PlaceBackfillData, number> {
    const worker = new Worker<PlaceBackfillData, number>(
        QUEUE_NAMES.PLACES,
        (job) => backfillPlaces(db, job.data.after, (after) => job.updateData({ after })),
        { connection: getRedisConnectionOptions(), concurrency: 1 },
    );

    worker.on('completed', (job, rows) => {
        logger.info('Place backfill completed', { jobId: job.id, rows });
    });

    worker.on('failed', (job, error) => {
        logger.error('Place backfill failed', error, { jobId: job?.id });
    });

    worker.on('error', (error) => {
        logger.error('Worker error', error);
    });

    schedulePlaceBackfill().catch((error: unknown) => {
        logger.error('Failed to queue the place backfill', error instanceof Error ? error : new Error(String(error)));
    });

    logger.info('Places worker started');

    return worker;
}
