import { Queue } from 'bullmq';
import { loadPlaceDataset } from '../places/dataset';
import { QUEUE_NAMES } from './queue.config';
import { getRedisConnectionOptions } from './redis';

export interface PlaceBackfillData {
    /** The last document id done; null from the start. */
    after: string | null;
}

let placesQueueInstance: Queue<PlaceBackfillData> | null = null;

export function getPlacesQueue(): Queue<PlaceBackfillData> {
    placesQueueInstance ??= new Queue<PlaceBackfillData>(QUEUE_NAMES.PLACES, { connection: getRedisConnectionOptions() });

    return placesQueueInstance;
}

/**
 * Queues the place backfill for the current dataset; a no-op without one. The job id names the dataset, so restarts do
 * not stack jobs; a finished job is removed, and a later one finds nothing left to do.
 */
export async function schedulePlaceBackfill(): Promise<void> {
    const dataset = loadPlaceDataset();

    if (!dataset) return;

    await getPlacesQueue().add(
        'backfill',
        { after: null },
        {
            jobId: 'place-backfill-' + dataset.version,
            attempts: 5,
            backoff: { type: 'exponential', delay: 60_000 },
            removeOnComplete: true,
            removeOnFail: true,
        },
    );
}

export async function closePlacesQueue(): Promise<void> {
    if (placesQueueInstance) {
        await placesQueueInstance.close();
        placesQueueInstance = null;
    }
}
