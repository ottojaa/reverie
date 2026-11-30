import { env } from '../config/env';

// Queue names
export const QUEUE_NAMES = {
    OCR: 'ocr-queue',
    OCR_BACKGROUND: 'ocr-background',
    THUMBNAIL: 'thumbnail-queue',
    THUMBNAIL_BACKGROUND: 'thumbnail-background',
    LLM: 'llm-queue',
    TRIM: 'trim-queue',
    TRASH: 'trash-queue',
    PLACES: 'places-queue',
    EMBED: 'embed-queue',
    TRANSCODE: 'transcode-queue',
    TRANSCODE_BACKGROUND: 'transcode-background',
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

// Default job options
export const DEFAULT_JOB_OPTIONS = {
    attempts: env.JOB_RETRY_ATTEMPTS,
    backoff: {
        type: 'exponential' as const,
        delay: env.JOB_RETRY_BACKOFF_MS,
    },
    removeOnComplete: {
        count: 100, // Keep last 100 completed jobs
        age: 24 * 60 * 60, // Or 24 hours
    },
    removeOnFail: {
        count: 1000, // Keep last 1000 failed jobs for debugging
    },
};

// Queue-specific concurrency
export const QUEUE_CONCURRENCY = {
    [QUEUE_NAMES.OCR]: env.JOB_CONCURRENCY_OCR,
    [QUEUE_NAMES.OCR_BACKGROUND]: env.JOB_CONCURRENCY_OCR_BACKGROUND,
    [QUEUE_NAMES.THUMBNAIL]: env.JOB_CONCURRENCY_THUMBNAIL,
    [QUEUE_NAMES.THUMBNAIL_BACKGROUND]: env.JOB_CONCURRENCY_THUMBNAIL_BACKGROUND,
    [QUEUE_NAMES.LLM]: env.JOB_CONCURRENCY_LLM,
    [QUEUE_NAMES.TRIM]: env.JOB_CONCURRENCY_TRIM,
    [QUEUE_NAMES.EMBED]: env.JOB_CONCURRENCY_EMBED,
    [QUEUE_NAMES.TRANSCODE]: env.JOB_CONCURRENCY_TRANSCODE,
    [QUEUE_NAMES.TRANSCODE_BACKGROUND]: env.JOB_CONCURRENCY_TRANSCODE_BACKGROUND,
};
