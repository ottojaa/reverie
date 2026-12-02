import type { JobStatus, JobType, TargetType } from '../db/schema';

export interface CreateJobParams {
    userId: string;
    jobType: JobType;
    targetType: TargetType;
    targetId: string;
    priority?: number;
}

export interface JobRecord {
    id: string;
    job_type: JobType;
    target_type: TargetType;
    target_id: string;
    status: JobStatus;
    priority: number;
    attempts: number;
    error_message: string | null;
    result: Record<string, unknown> | null;
    created_at: Date;
    started_at: Date | null;
    completed_at: Date | null;
    duration_ms: number | null;
}

export interface JobStatusUpdate {
    status: JobStatus;
    attempts?: number;
    error_message?: string | null;
    result?: Record<string, unknown> | null;
    started_at?: Date | null;
    completed_at?: Date | null;
    duration_ms?: number | null;
}

// Error types for job processing
export class RetryableJobError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'RetryableJobError';
    }
}

export class NonRetryableJobError extends Error {
    /** A stable name for why the job failed, kept on the failed job's `result` and sent with its `job:failed` event. */
    readonly code: string | undefined;

    constructor(message: string, code?: string) {
        super(message);
        this.name = 'NonRetryableJobError';
        this.code = code;
    }
}
