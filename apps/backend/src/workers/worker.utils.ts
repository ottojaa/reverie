import type { Job } from 'bullmq';
import type { JobStatus, JobType } from '../db/schema';
import { getJobService } from '../jobs/job.service';
import { NonRetryableJobError } from '../jobs/job.types';
import { getRedisPublisher, JOB_EVENTS_CHANNEL } from '../queues/redis';

export interface JobEventPayload {
    type: 'job:started' | 'job:progress' | 'job:complete' | 'job:failed';
    job_id: string;
    // Owner of the target document; the subscriber routes each event to this user's room only.
    user_id?: string;
    job_type?: JobType;
    document_id?: string;
    folder_id?: string;
    session_id?: string;
    status: JobStatus;
    progress?: number;
    error_message?: string;
    result?: unknown;
    timestamp: string;
}

/**
 * Publish a job event to Redis pub/sub
 */
export async function publishJobEvent(event: JobEventPayload): Promise<void> {
    const publisher = getRedisPublisher();
    await publisher.publish(JOB_EVENTS_CHANNEL, JSON.stringify(event));
}

/**
 * Publish job started event
 */
export async function publishJobStarted(jobId: string, documentId?: string, sessionId?: string, userId?: string, jobType?: JobType): Promise<void> {
    const event: JobEventPayload = {
        type: 'job:started',
        job_id: jobId,
        status: 'processing',
        progress: 0,
        timestamp: new Date().toISOString(),
    };

    if (userId) event.user_id = userId;

    if (jobType) event.job_type = jobType;

    if (documentId) event.document_id = documentId;

    if (sessionId) event.session_id = sessionId;

    await publishJobEvent(event);
}

/**
 * Publish job progress event
 */
export async function publishJobProgress(
    jobId: string,
    progress: number,
    documentId?: string,
    sessionId?: string,
    userId?: string,
    jobType?: JobType,
): Promise<void> {
    const event: JobEventPayload = {
        type: 'job:progress',
        job_id: jobId,
        status: 'processing',
        progress,
        timestamp: new Date().toISOString(),
    };

    if (userId) event.user_id = userId;

    if (jobType) event.job_type = jobType;

    if (documentId) event.document_id = documentId;

    if (sessionId) event.session_id = sessionId;

    await publishJobEvent(event);
}

/**
 * Publish job complete event
 */
export async function publishJobComplete(
    jobId: string,
    result?: unknown,
    documentId?: string,
    sessionId?: string,
    userId?: string,
    status: JobStatus = 'complete',
    jobType?: JobType,
): Promise<void> {
    const event: JobEventPayload = {
        type: 'job:complete',
        job_id: jobId,
        status,
        progress: 100,
        timestamp: new Date().toISOString(),
    };

    if (userId) event.user_id = userId;

    if (jobType) event.job_type = jobType;

    if (documentId) event.document_id = documentId;

    if (sessionId) event.session_id = sessionId;

    if (result !== undefined) event.result = result;

    await publishJobEvent(event);
}

/**
 * Publish job failed event
 */
export async function publishJobFailed(
    jobId: string,
    errorMessage: string,
    documentId?: string,
    sessionId?: string,
    userId?: string,
    jobType?: JobType,
    code?: string,
): Promise<void> {
    const event: JobEventPayload = {
        type: 'job:failed',
        job_id: jobId,
        status: 'failed',
        progress: 0,
        error_message: errorMessage,
        timestamp: new Date().toISOString(),
    };

    if (code !== undefined) event.result = { code };

    if (userId) event.user_id = userId;

    if (jobType) event.job_type = jobType;

    if (documentId) event.document_id = documentId;

    if (sessionId) event.session_id = sessionId;

    await publishJobEvent(event);
}

function isSkippedResult(result: unknown): boolean {
    return typeof result === 'object' && result !== null && 'skipped' in result && result.skipped === true;
}

export interface TrackingOptions {
    /** Callback to store duration in the appropriate result table */
    storeDuration?: (documentId: string, durationMs: number) => Promise<void>;
    /** Sent with every event so clients can tell what kind of job it was. */
    jobType?: JobType;
}

/**
 * Base job processor wrapper that handles common logic:
 * - Updates job status in DB
 * - Publishes events to Redis
 * - Handles errors and retries
 * - Measures and stores processing duration
 */
export async function processJobWithTracking<TData extends { documentId: string; sessionId?: string | undefined; userId?: string | undefined }, TResult>(
    job: Job<TData>,
    processor: (job: Job<TData>) => Promise<TResult>,
    options?: TrackingOptions,
): Promise<TResult> {
    const jobService = getJobService();
    const { documentId, sessionId, userId } = job.data;
    const jobId = job.id!;

    try {
        // Mark job as started
        await jobService.markJobStarted(jobId);
        await publishJobStarted(jobId, documentId, sessionId, userId, options?.jobType);

        // Process the job with timing
        const startTime = Date.now();
        const result = await processor(job);
        const durationMs = Date.now() - startTime;

        // A processor that deliberately did nothing (e.g. a locked document) ends skipped, not complete.
        const isSkipped = isSkippedResult(result);

        if (isSkipped) {
            await jobService.markJobSkipped(jobId, result as Record<string, unknown>, durationMs);
        } else {
            await jobService.markJobComplete(jobId, result as Record<string, unknown>, durationMs);
        }

        // Store duration in the result table if callback provided
        if (options?.storeDuration) {
            await options.storeDuration(documentId, durationMs);
        }

        await publishJobComplete(jobId, result, documentId, sessionId, userId, isSkipped ? 'skipped' : 'complete', options?.jobType);

        return result;
    } catch (error) {
        const errorMessage = error instanceof Error ? error.message : 'Unknown error';
        const isNonRetryable = error instanceof NonRetryableJobError;

        // Increment attempts
        const attempts = await jobService.incrementAttempts(jobId);

        // Check if we should retry
        const maxAttempts = job.opts.attempts ?? 3;
        const shouldRetry = !isNonRetryable && attempts < maxAttempts;

        if (!shouldRetry) {
            // Mark as failed (no more retries)
            const code = error instanceof NonRetryableJobError ? error.code : undefined;

            await jobService.markJobFailed(jobId, errorMessage, attempts, code);
            await publishJobFailed(jobId, errorMessage, documentId, sessionId, userId, options?.jobType, code);
        }

        // Re-throw to let BullMQ handle retry logic
        throw error;
    }
}

/**
 * Create a logger for workers
 */
export function createWorkerLogger(workerName: string) {
    return {
        info: (message: string, meta?: Record<string, unknown>) => {
            console.log(`[${workerName}] ${message}`, meta ? JSON.stringify(meta) : '');
        },
        warn: (message: string, meta?: Record<string, unknown>) => {
            console.warn(`[${workerName}] ${message}`, meta ? JSON.stringify(meta) : '');
        },
        error: (message: string, error?: Error, meta?: Record<string, unknown>) => {
            console.error(`[${workerName}] ${message}`, error?.stack ?? '', meta ? JSON.stringify(meta) : '');
        },
        debug: (message: string, meta?: Record<string, unknown>) => {
            if (process.env.NODE_ENV !== 'production') {
                console.debug(`[${workerName}] ${message}`, meta ? JSON.stringify(meta) : '');
            }
        },
    };
}
