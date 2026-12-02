import { db } from '../db/kysely';
import { removeTrimJob } from '../queues/trim.queue';
import { LIVE_JOB_STATUSES, toLiveJobCutoff } from '../transcode/queue-transcode';

/** The id of the document's trim that is in line or running, or null. Older leftovers (a Redis that lost its queue) do not count. */
export async function fetchLiveTrimJobId(documentId: string): Promise<string | null> {
    const row = await db
        .selectFrom('processing_jobs')
        .select('id')
        .where('job_type', '=', 'video_trim')
        .where('target_type', '=', 'document')
        .where('target_id', '=', documentId)
        .where('status', 'in', LIVE_JOB_STATUSES)
        .where('created_at', '>', toLiveJobCutoff())
        .orderBy('created_at', 'desc')
        .limit(1)
        .executeTakeFirst();

    return row?.id ?? null;
}

/** Whether the trim's job row is still there: a revert deletes the rows of the trims it cancels. */
export async function hasTrimJobRow(jobId: string): Promise<boolean> {
    const row = await db.selectFrom('processing_jobs').select('id').where('id', '=', jobId).executeTakeFirst();

    return row !== undefined;
}

/**
 * Cancels the document's live trims: their job rows go, and the ones that have not started leave the queue. A trim that is
 * running checks for its row before it changes the document, so it drops its output instead.
 */
export async function cancelTrimJobs(documentId: string): Promise<void> {
    const rows = await db
        .deleteFrom('processing_jobs')
        .where('job_type', '=', 'video_trim')
        .where('target_type', '=', 'document')
        .where('target_id', '=', documentId)
        .where('status', 'in', LIVE_JOB_STATUSES)
        .returning('id')
        .execute();

    await Promise.all(
        rows.map((row) => removeTrimJob(row.id).catch((err: unknown) => console.error('Failed to remove a cancelled trim from the queue:', err))),
    );
}
