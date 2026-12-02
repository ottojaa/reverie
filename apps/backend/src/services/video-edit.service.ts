import { AppError, ConflictError, NotFoundError, ValidationError, VideoEditSaveSchema, type VideoEditSave } from '@reverie/shared';
import { db } from '../db/kysely';
import type { Document } from '../db/schema';
import { getJobService } from '../jobs/job.service';
import { promoteToNormal } from '../queues/lane';
import { addTrimJob } from '../queues/trim.queue';
import { toStaleBaseError, isVideoMime } from './edit-errors';
import { withEditLock } from './edit-lock';
import { getUploadService } from './upload.service';
import { fetchLiveTrimJobId } from './video-trim-jobs';

/**
 * Trims of a video that keep the untouched original (migration 038). The request only checks and queues: the cut is
 * made by the trim worker, which swaps the result in (see `workers/trim.worker.ts`).
 */

/** 415 for a document the edit is not meant for: a photo sent a video recipe, or a video sent anything but one. */
function recipeDoesNotFit(): AppError {
    return new AppError(415, 'RECIPE_KIND_MISMATCH', 'A video is trimmed with a video_trim recipe, and only videos take one');
}

/**
 * The JSON body of a video edit. A recipe of another kind (a photo's has no `kind`) answers 415; one that is the right
 * kind but malformed answers 400.
 */
export function parseVideoEditBody(document: Pick<Document, 'mime_type'>, body: unknown): VideoEditSave {
    if (!isVideoMime(document.mime_type)) throw recipeDoesNotFit();

    const recipe = typeof body === 'object' && body !== null && 'recipe' in body ? body.recipe : undefined;

    if (typeof recipe === 'object' && recipe !== null && !('kind' in recipe && recipe.kind === 'video_trim')) throw recipeDoesNotFit();

    return VideoEditSaveSchema.parse(body);
}

/** The longest range a trim may ask for: the original's length, rounded up to the millisecond a phone's end handle can name. */
function toDurationLimitMs(document: Document): number | null {
    const seconds = document.original_duration_seconds ?? document.duration_seconds;

    return seconds === null ? null : Math.ceil(seconds * 1000);
}

function assertRangeInside(document: Document, endMs: number): void {
    const limit = toDurationLimitMs(document);

    if (limit === null) throw new ValidationError('The length of this video is not known yet, so a trim cannot be checked');

    if (endMs > limit) throw new ValidationError('The trim ends after the video does: ' + limit + ' ms');
}

async function requestNow(documentId: string, userId: string, body: VideoEditSave): Promise<string> {
    const document = await getUploadService().getDocument(documentId, userId);

    if (!document) throw new NotFoundError('Document', documentId);

    if (!isVideoMime(document.mime_type)) throw recipeDoesNotFit();

    if (document.file_hash !== body.base_file_hash) throw toStaleBaseError(document.mime_type);

    if ((await fetchLiveTrimJobId(documentId)) !== null) throw new ConflictError('A trim of this video is already in progress');

    assertRangeInside(document, body.recipe.end_ms);

    // The job row is written under the lock too, so a second request waiting for its turn sees it.
    const job = await getJobService().createJob({ userId, jobType: 'video_trim', targetType: 'document', targetId: documentId, priority: 5 });

    try {
        await promoteToNormal(documentId);
        await addTrimJob(
            {
                documentId,
                userId,
                start: body.recipe.start_ms / 1000,
                end: body.recipe.end_ms / 1000,
                saveAsCopy: body.as_copy === true,
                mode: body.as_copy ? 'copy' : 'edit',
                baseFileHash: body.base_file_hash,
                recipe: body.recipe,
            },
            job.id,
        );
    } catch (err) {
        // A row with no queued job would look like a trim in progress for a week.
        await db.deleteFrom('processing_jobs').where('id', '=', job.id).execute();

        throw err;
    }

    return job.id;
}

/**
 * Queues the trim of a video's original and answers the job id. Answers 409 when the video is no longer the file the
 * trimmer opened or already has a trim in progress, 415 when it is not a video, and 400 when the range is outside the
 * original.
 */
export function requestVideoEdit(documentId: string, userId: string, body: VideoEditSave): Promise<string> {
    return withEditLock(documentId, () => requestNow(documentId, userId, body));
}
