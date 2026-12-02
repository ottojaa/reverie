import { AppError, NotFoundError, type PhotoEditRecipe } from '@reverie/shared';
import { sql } from 'kysely';
import { db } from '../db/kysely';
import type { Document } from '../db/schema';
import type { UploadedFile } from '../utils/upload-files';
import { toStaleBaseError, isVideoMime } from './edit-errors';
import { withEditLock } from './edit-lock';
import { cancelTrimJobs } from './video-trim-jobs';
import { canGenerateThumbnail, getFileCategory, getStorageService } from './storage.service';
import { correctMimeType, getUploadService } from './upload.service';

/**
 * Edits that keep the untouched original (migration 037 for photos, 038 for video trims).
 *
 * Saving stores the editor's full-size rendering and makes it the shown file; the first save moves the file that was
 * shown into the `original_*` columns (a pointer move, the bytes stay where they are). Reverting makes the original
 * the shown file again. Either way the row changes first and the files that nothing points at any more are deleted
 * after: a crash in between leaves a file without a row, never a row without its file.
 */

export interface SaveEditInput {
    documentId: string;
    userId: string;
    /** The full-size rendering, already received into a temp file. */
    file: UploadedFile;
    recipe: PhotoEditRecipe;
    /** The `file_hash` the editor opened: the shown file's, not the original's. */
    baseFileHash: string;
}

function isRaster(mimeType: string): boolean {
    return getFileCategory(mimeType) === 'image' && mimeType !== 'image/svg+xml';
}

function notAnImage(): AppError {
    return new AppError(415, 'NOT_AN_IMAGE', 'Only photos can be edited');
}

async function loadEditable(documentId: string, userId: string): Promise<Document> {
    const document = await getUploadService().getDocument(documentId, userId);

    if (!document) throw new NotFoundError('Document', documentId);

    return document;
}

/**
 * Deletes what the document's previous state left behind, then starts its processing over for the new shown file.
 * The thumbnails go before the jobs are queued: the old and the new thumbnails share their paths, so a thumbnail made
 * by a job that already ran would be deleted with the old ones.
 */
export async function settleAfterChange(before: Document, after: Document, previousRendition: string | null, keepJobId?: string): Promise<void> {
    const uploads = getUploadService();

    try {
        if (previousRendition) await uploads.releaseStoredFile(previousRendition, after.user_id);

        // A video's HLS renditions are kept by content hash: a rendition that stopped being shown takes its set along
        // unless another document has it. A hash the document still shows or keeps as its original (a first save, or
        // the same cut saved again) keeps its set.
        const keepsSet = before.file_hash === after.file_hash || before.file_hash === after.original_file_hash;

        if (isVideoMime(before.mime_type) && !keepsSet) await uploads.deleteTranscodeSets([before.file_hash], after.id);

        await uploads.deleteThumbnailFiles(before.thumbnail_paths, after.user_id);
    } catch (err) {
        console.error('Failed to delete files of an edited document from storage:', err);
    }

    await uploads.restartProcessing(after, canGenerateThumbnail(after.mime_type, after.original_filename), keepJobId);
}

async function storeAndSwap(input: SaveEditInput, document: Document): Promise<Document> {
    const { documentId, userId, file, recipe, baseFileHash } = input;
    const storage = getStorageService();
    const mimeType = correctMimeType(file.filename, file.mimetype);

    if (!isRaster(mimeType)) throw notAnImage();

    const processed = await storage.processAndStoreFile(file, mimeType, await storage.getUserStorageContext(userId));
    // The first edit keeps what was shown as the original; later ones leave the original alone.
    const updated = await db
        .updateTable('documents')
        .set({
            original_file_path: sql<string>`coalesce(original_file_path, file_path)`,
            original_file_hash: sql<string>`coalesce(original_file_hash, file_hash)`,
            original_mime_type: sql<string>`coalesce(original_mime_type, mime_type)`,
            original_size_bytes: sql<number>`coalesce(original_size_bytes, size_bytes)`,
            original_width: sql<number | null>`case when original_file_path is null then width else original_width end`,
            original_height: sql<number | null>`case when original_file_path is null then height else original_height end`,
            edit_recipe: recipe,
            edited_at: new Date(),
            file_path: processed.storagePath,
            file_hash: processed.hash,
            mime_type: mimeType,
            size_bytes: file.size,
            width: processed.width,
            height: processed.height,
            thumbnail_blurhash: processed.blurhash,
            thumbnail_paths: null,
            ocr_status: 'pending',
            thumbnail_status: canGenerateThumbnail(mimeType, file.filename) ? 'pending' : 'complete',
            updated_at: new Date(),
        })
        // The hash is compared in the update itself: a save that lost a race with another change must not win it.
        .where('id', '=', documentId)
        .where('user_id', '=', userId)
        .where('file_hash', '=', baseFileHash)
        .where('file_path', '=', document.file_path)
        .where('deleted_at', 'is', null)
        .returningAll()
        .executeTakeFirst();

    if (updated) return updated;

    await getUploadService()
        .releaseStoredFile(processed.storagePath, userId)
        .catch((err: unknown) => console.error('Failed to delete a rejected rendering from storage:', err));

    throw toStaleBaseError(document.mime_type);
}

async function saveEditNow(input: SaveEditInput): Promise<Document> {
    const document = await loadEditable(input.documentId, input.userId);

    if (!isRaster(document.mime_type)) throw notAnImage();

    if (document.file_hash !== input.baseFileHash) throw toStaleBaseError(document.mime_type);

    const updated = await storeAndSwap(input, document);
    // Nothing to free after a first save: the file that was shown is now the original.
    const previousRendition = document.original_file_path === null ? null : document.file_path;

    await settleAfterChange(document, updated, previousRendition);

    return updated;
}

/**
 * Keeps the rendering as the shown file of the photo, with the recipe beside it. Answers 409 when the photo is no
 * longer the file the editor opened, 415 when the photo or the rendering is not a raster image.
 */
export function saveEdit(input: SaveEditInput): Promise<Document> {
    return withEditLock(input.documentId, () => saveEditNow(input));
}

async function revertEditNow(documentId: string, userId: string): Promise<Document> {
    const document = await loadEditable(documentId, userId);

    // A trim in line was asked for against the file that is about to stop being shown.
    await cancelTrimJobs(documentId);

    if (document.original_file_path === null) return document;

    const videoColumns = isVideoMime(document.mime_type)
        ? {
              duration_seconds: sql<number | null>`original_duration_seconds`,
              original_duration_seconds: null,
              // The original's renditions are still there; the thumbnail step queues the transcode that finds them.
              transcode_status: 'pending' as const,
          }
        : {};

    const updated = await db
        .updateTable('documents')
        .set({
            file_path: sql<string>`original_file_path`,
            file_hash: sql<string>`original_file_hash`,
            mime_type: sql<string>`original_mime_type`,
            size_bytes: sql<number>`original_size_bytes`,
            width: sql<number | null>`original_width`,
            height: sql<number | null>`original_height`,
            original_file_path: null,
            original_file_hash: null,
            original_mime_type: null,
            original_size_bytes: null,
            original_width: null,
            original_height: null,
            ...videoColumns,
            edit_recipe: null,
            edited_at: null,
            thumbnail_paths: null,
            ocr_status: 'pending',
            thumbnail_status: 'pending',
            updated_at: new Date(),
        })
        .where('id', '=', documentId)
        .where('user_id', '=', userId)
        .where('original_file_path', '=', document.original_file_path)
        .where('deleted_at', 'is', null)
        .returningAll()
        .executeTakeFirst();

    // Reverted by another request in the meantime.
    if (!updated) return loadEditable(documentId, userId);

    await settleAfterChange(document, updated, document.file_path);

    return updated;
}

/**
 * Makes the original the shown file again and frees the rendition. A document that was not edited is returned as it is.
 * Any trim of a video that is in line is cancelled.
 */
export function revertEdit(documentId: string, userId: string): Promise<Document> {
    return withEditLock(documentId, () => revertEditNow(documentId, userId));
}
