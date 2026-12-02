import type { VideoTrimRecipe } from '@reverie/shared';
import { Queue } from 'bullmq';
import { fetchLaneJob } from './lane';
import { getRedisConnectionOptions } from './redis';
import { QUEUE_NAMES, DEFAULT_JOB_OPTIONS } from './queue.config';

export interface TrimJobData {
    documentId: string;
    userId: string;
    /** Seconds on the timeline of the file `mode` says is cut. */
    start: number;
    end: number;
    saveAsCopy: boolean;
    sessionId?: string;
    /**
     * `edit` and `copy` cut the original from a recipe (`PUT /documents/:id/edit`); `legacy` is the web's trim, whose
     * seconds are on the shown file's timeline. A job queued before modes existed has none and is a legacy job.
     */
    mode?: 'edit' | 'copy' | 'legacy';
    /** The `file_hash` the trim was requested against (`edit` mode): the swap only happens while it is still shown. */
    baseFileHash?: string;
    recipe?: VideoTrimRecipe;
}

export interface TrimJobResult {
    newDocumentId?: string;
    /** The trim was cancelled before it changed anything (the video was reverted), so its cut was dropped. */
    skipped?: boolean;
}

let trimQueueInstance: Queue | null = null;

export function getTrimQueue(): Queue {
    if (!trimQueueInstance) {
        trimQueueInstance = new Queue(QUEUE_NAMES.TRIM, {
            connection: getRedisConnectionOptions(),
            defaultJobOptions: DEFAULT_JOB_OPTIONS,
        });
    }

    return trimQueueInstance;
}

export async function addTrimJob(data: TrimJobData, jobId: string): Promise<void> {
    const queue = getTrimQueue();
    const { options } = await fetchLaneJob(data.documentId, { jobId, priority: 5 });
    await queue.add('trim-video', data, options);
}

/** Takes a trim that has not started out of the queue. One that is running is locked and stays: its worker finds its job row gone. */
export async function removeTrimJob(jobId: string): Promise<void> {
    const job = await getTrimQueue().getJob(jobId);

    await job?.remove().catch(() => {});
}

export async function closeTrimQueue(): Promise<void> {
    if (trimQueueInstance) {
        await trimQueueInstance.close();
        trimQueueInstance = null;
    }
}
