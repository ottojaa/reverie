import { EDIT_CONFLICT_JOB_CODE, type VideoTrimRecipe } from '@reverie/shared';
import { sql } from 'kysely';
import { db } from '../db/kysely';
import type { Document } from '../db/schema';
import { NonRetryableJobError } from '../jobs/job.types';
import { probeVideoFile } from '../media/video-probe';
import type { UploadedFile } from '../utils/upload-files';
import { withEditLock } from './edit-lock';
import { settleAfterChange } from './photo-edit.service';
import { getStorageService } from './storage.service';
import { getUploadService } from './upload.service';
import { hasTrimJobRow } from './video-trim-jobs';

export interface TrimSwapInput {
    /** The trim job: its processing_jobs row is the proof that the trim was not cancelled, and it survives the swap. */
    jobId: string;
    documentId: string;
    userId: string;
    /** The cut, in a temp file. */
    trimmed: UploadedFile;
    recipe: VideoTrimRecipe;
    /** The `file_hash` the trim was requested against. */
    baseFileHash: string;
}

function editConflict(message: string): NonRetryableJobError {
    return new NonRetryableJobError(message, EDIT_CONFLICT_JOB_CODE);
}

/** The duration of the cut itself: a stream copy starts on a keyframe, so it is not `end_ms - start_ms`. */
async function probeDurationSeconds(path: string): Promise<number | null> {
    const probe = await probeVideoFile(path).catch(() => null);

    return probe?.durationSeconds ?? null;
}

async function storeAndSwap(input: TrimSwapInput, before: Document): Promise<Document> {
    const { documentId, userId, trimmed, recipe, baseFileHash } = input;
    const storage = getStorageService();
    const durationSeconds = await probeDurationSeconds(trimmed.tempPath);
    const processed = await storage.processAndStoreFile(trimmed, before.mime_type, await storage.getUserStorageContext(userId));
    // The first trim keeps what was shown as the original; later ones leave the original alone.
    const updated = await db
        .updateTable('documents')
        .set({
            original_file_path: sql<string>`coalesce(original_file_path, file_path)`,
            original_file_hash: sql<string>`coalesce(original_file_hash, file_hash)`,
            original_mime_type: sql<string>`coalesce(original_mime_type, mime_type)`,
            original_size_bytes: sql<number>`coalesce(original_size_bytes, size_bytes)`,
            original_width: sql<number | null>`case when original_file_path is null then width else original_width end`,
            original_height: sql<number | null>`case when original_file_path is null then height else original_height end`,
            original_duration_seconds: sql<number | null>`case when original_file_path is null then duration_seconds else original_duration_seconds end`,
            edit_recipe: recipe,
            edited_at: new Date(),
            file_path: processed.storagePath,
            file_hash: processed.hash,
            size_bytes: trimmed.size,
            duration_seconds: durationSeconds,
            // The poster, the HLS renditions and the OCR text are made again for the cut.
            thumbnail_paths: null,
            ocr_status: 'pending',
            thumbnail_status: 'pending',
            transcode_status: 'pending',
            updated_at: new Date(),
        })
        // The hash is compared in the update itself: a trim that lost a race with another change must not win it.
        .where('id', '=', documentId)
        .where('user_id', '=', userId)
        .where('file_hash', '=', baseFileHash)
        .where('file_path', '=', before.file_path)
        .where('deleted_at', 'is', null)
        .returningAll()
        .executeTakeFirst();

    if (updated) return updated;

    await getUploadService()
        .releaseStoredFile(processed.storagePath, userId)
        .catch((err: unknown) => console.error('Failed to delete a rejected trim from storage:', err));

    throw editConflict('The video changed while it was being trimmed');
}

async function swapNow(input: TrimSwapInput): Promise<{ skipped: boolean }> {
    // A revert (or a newer request) takes the row away: the trim was cancelled and its cut is dropped.
    if (!(await hasTrimJobRow(input.jobId))) return { skipped: true };

    const before = await getUploadService().getDocument(input.documentId, input.userId);

    if (!before) throw new NonRetryableJobError('Document not found: ' + input.documentId);

    if (before.file_hash !== input.baseFileHash) throw editConflict('The video changed while it was being trimmed');

    const updated = await storeAndSwap(input, before);
    // Nothing to free after a first trim: the file that was shown is now the original.
    const previousRendition = before.original_file_path === null ? null : before.file_path;

    await settleAfterChange(before, updated, previousRendition, input.jobId);

    return { skipped: false };
}

/**
 * Makes the cut the shown file of the video, with the recipe beside it, unless the trim was cancelled. Fails the job
 * with the `edit_conflict` code, not to be retried, when the video is no longer the file the trim was requested for.
 */
export function swapInTrim(input: TrimSwapInput): Promise<{ skipped: boolean }> {
    return withEditLock(input.documentId, () => swapNow(input));
}
