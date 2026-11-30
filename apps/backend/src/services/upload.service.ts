import type { ProcessingLane } from '@reverie/shared';
import { randomUUID } from 'crypto';
import { sql, type Kysely } from 'kysely';
import { extname } from 'path';
import { db } from '../db/kysely';
import type { Database, Document, NewDocument, NewProcessingJob } from '../db/schema';
import { promoteToNormal } from '../queues/lane';
import { addOcrJob } from '../queues/ocr.queue';
import { toPhotoMetadataValues } from '../ocr/exif-extractor';
import { addThumbnailJob } from '../queues/thumbnail.queue';
import { deleteTranscodeSetIfUnused } from '../transcode/cleanup';
import { getDeduplicatedFilename, toNumberedCopyPattern } from '../utils/filename';
import { oneAtATime } from '../utils/one-at-a-time';
import type { UploadedFile } from '../utils/upload-files';
import { excludeTrashed } from './privacy';
import { canGenerateThumbnail, getFileCategory, getStorageService, type UserStorageContext } from './storage.service';

export type ConflictStrategy = 'replace' | 'keep_both';

/**
 * Extension-to-MIME fallback for files that arrive with a generic type (application/octet-stream):
 * browsers do that for a few types, curl (see upload_local_files) for most text, image and office files.
 */
const EXTENSION_MIME_MAP: Record<string, string> = {
    // Video
    '.mov': 'video/quicktime',
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.avi': 'video/x-msvideo',
    '.mkv': 'video/x-matroska',
    '.m4v': 'video/x-m4v',
    // Audio
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.ogg': 'audio/ogg',
    '.flac': 'audio/flac',
    '.m4a': 'audio/mp4',
    // Image (rare misdetections)
    '.heic': 'image/heic',
    '.heif': 'image/heif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.png': 'image/png',
    '.gif': 'image/gif',
    '.tif': 'image/tiff',
    '.tiff': 'image/tiff',
    '.bmp': 'image/bmp',
    // Documents
    '.pdf': 'application/pdf',
    '.txt': 'text/plain',
    '.md': 'text/markdown',
    '.csv': 'text/csv',
    '.json': 'application/json',
    '.doc': 'application/msword',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xls': 'application/vnd.ms-excel',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    '.ppt': 'application/vnd.ms-powerpoint',
    '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    '.odt': 'application/vnd.oasis.opendocument.text',
    '.ods': 'application/vnd.oasis.opendocument.spreadsheet',
    '.odp': 'application/vnd.oasis.opendocument.presentation',
};

/**
 * Correct generic/missing MIME types using file extension.
 * Trusts the browser-reported type unless it's a catch-all like application/octet-stream.
 */
function correctMimeType(filename: string, reportedMime: string): string {
    if (reportedMime && reportedMime !== 'application/octet-stream') {
        return reportedMime;
    }

    const ext = extname(filename).toLowerCase();

    return EXTENSION_MIME_MAP[ext] ?? reportedMime;
}

export type { UploadedFile };

export interface UploadResult {
    sessionId: string;
    documents: Document[];
    jobs: Array<{
        id: string;
        job_type: string;
        status: string;
        target_id: string;
    }>;
}

export class UploadService {
    private storageService = getStorageService();

    /**
     * Upload multiple files (with user context for storage quotas)
     * @param clientSessionId - Optional client-provided session ID for WebSocket correlation (avoids race with job events)
     * @param folderId - Left out: the top level.
     * @param conflictStrategy - When 'replace', delete existing docs in folder with same filename first. When 'keep_both', auto-rename with (n) suffix.
     * @param copyMetadataFromDocumentId - When set, copy photo_metadata from this document to each newly created document (for save-as-copy from image editor).
     * @param lane - 'background' for uploads nobody is waiting on: their processing yields to everything else.
     */
    async uploadFiles(
        files: UploadedFile[],
        userId: string,
        folderId?: string,
        clientSessionId?: string,
        conflictStrategy?: ConflictStrategy,
        copyMetadataFromDocumentId?: string,
        lane: ProcessingLane = 'normal',
    ): Promise<UploadResult> {
        const sessionId = clientSessionId ?? randomUUID();
        const resolvedFolderId = folderId ?? null;

        if (conflictStrategy === 'replace') {
            await this.trashDocumentsInFolderByFilenames(
                userId,
                resolvedFolderId,
                files.map((f) => f.filename),
            );
        }

        const userContext = await this.storageService.getUserStorageContext(userId);

        const promises = files.map(async (file) => {
            const result = await this.uploadSingleFile(
                file,
                userId,
                userContext,
                resolvedFolderId ?? undefined,
                sessionId,
                conflictStrategy,
                copyMetadataFromDocumentId,
                lane,
            );
            userContext.storageUsedBytes += file.size;

            return result;
        });

        // In the order the files were given, whichever finished first.
        const results = await Promise.all(promises);

        return {
            sessionId,
            documents: results.map((result) => result.document),
            jobs: results.flatMap((result) => result.jobs),
        };
    }

    /**
     * Get original_filename of all documents in a folder, or at the top level (for duplicate naming).
     */
    async getFilenamesInFolder(userId: string, folderId: string | null): Promise<string[]> {
        const rows = await excludeTrashed(
            db
                .selectFrom('documents')
                .select('original_filename')
                .where('user_id', '=', userId)
                .where('folder_id', folderId === null ? 'is' : '=', folderId),
            '',
        ).execute();

        return rows.map((r) => r.original_filename);
    }

    /**
     * Delete a document's stored files. The main file object is content-addressed
     * and may be shared by other document rows (duplicate uploads) — it is only
     * removed when this document holds the last reference. Thumbnails are
     * per-document (`thumbnails/<documentId>/…`) and always removed.
     */
    async deleteDocumentFiles(document: Pick<Document, 'id' | 'file_path' | 'file_hash' | 'mime_type' | 'thumbnail_paths'>, userId: string): Promise<void> {
        const otherReference = await db
            .selectFrom('documents')
            .select('id')
            .where('file_path', '=', document.file_path)
            .where('id', '!=', document.id)
            .executeTakeFirst();

        if (!otherReference) {
            await this.storageService.deleteFile(document.file_path, userId);
        }

        if (document.thumbnail_paths) {
            for (const path of Object.values(document.thumbnail_paths)) {
                await this.storageService.deleteFile(path, userId);
            }
        }

        // The HLS renditions are shared by content hash, so they go with the last document that has it.
        if (document.mime_type.startsWith('video/')) {
            await deleteTranscodeSetIfUnused(db, this.storageService, document.file_hash, document.id);
        }
    }

    /**
     * Send documents in a folder (or at the top level) that have one of the given filenames to the trash (used for the
     * replace strategy). The files stay until the trash is purged; see trash.service.
     */
    async trashDocumentsInFolderByFilenames(userId: string, folderId: string | null, filenames: string[]): Promise<void> {
        if (filenames.length === 0) return;

        await excludeTrashed(
            db
                .updateTable('documents')
                .set({ deleted_at: new Date() })
                .where('user_id', '=', userId)
                .where('folder_id', folderId === null ? 'is' : '=', folderId)
                .where('original_filename', 'in', filenames),
            '',
        ).execute();
    }

    private insertDocument(executor: Kysely<Database>, document: NewDocument): Promise<Document> {
        return executor.insertInto('documents').values(document).returningAll().executeTakeFirstOrThrow();
    }

    /**
     * Inserts the document under its name, or under the first `name (n)` its folder does not have. Picking and inserting
     * happen under one lock per user and folder, so concurrent uploads of a name each get their own. The in-process queue
     * keeps the ones waiting from each holding a pool connection; the database lock is what makes the pick safe.
     */
    private insertUnderFreeName(document: NewDocument): Promise<Document> {
        const key = 'upload-name:' + document.user_id + ':' + document.folder_id;

        return oneAtATime(key, () =>
            db.transaction().execute(async (trx) => {
                await sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`.execute(trx);

                const taken = await this.fetchTakenNames(trx, document.user_id, document.folder_id ?? null, document.original_filename);
                const name = getDeduplicatedFilename(taken, document.original_filename);

                return this.insertDocument(trx, { ...document, original_filename: name });
            }),
        );
    }

    /** Which of a name and its numbered copies a folder, or the top level, already has. */
    private async fetchTakenNames(executor: Kysely<Database>, userId: string, folderId: string | null, filename: string): Promise<string[]> {
        const rows = await excludeTrashed(
            executor
                .selectFrom('documents')
                .select('original_filename')
                .where('user_id', '=', userId)
                .where('folder_id', folderId === null ? 'is' : '=', folderId)
                .where((eb) => eb.or([eb('original_filename', '=', filename), eb('original_filename', 'like', toNumberedCopyPattern(filename))])),
            '',
        ).execute();

        return rows.map((r) => r.original_filename);
    }

    /**
     * Upload a single file
     * @param conflictStrategy - 'keep_both' numbers the name if the folder has it; otherwise the file's own name is used.
     * @param copyMetadataFromDocumentId - When set, copy photo_metadata from this document to the new document
     */
    private async uploadSingleFile(
        file: UploadedFile,
        userId: string,
        userContext: UserStorageContext,
        folderId: string | undefined,
        sessionId: string,
        conflictStrategy?: ConflictStrategy,
        copyMetadataFromDocumentId?: string,
        lane: ProcessingLane = 'normal',
    ): Promise<{ document: Document; jobs: Array<{ id: string; job_type: string; status: string; target_id: string }> }> {
        // Correct generic MIME types (e.g. application/octet-stream for .mov files)
        const mimeType = correctMimeType(file.filename, file.mimetype);

        // Process and store the file (with user context for quotas). Identical
        // content deduplicates at the STORAGE layer only (content-addressed path)
        // — every upload gets its own document row. Deletion must therefore go
        // through deleteDocumentFiles, which refcounts the shared object.
        const processed = await this.storageService.processAndStoreFile(file, mimeType, userContext);

        // Determine if we can generate thumbnails for this file type
        const canThumbnail = canGenerateThumbnail(mimeType, file.filename);

        // Create document record (with user_id)
        const newDocument: NewDocument = {
            user_id: userId,
            folder_id: folderId ?? null,
            file_path: processed.storagePath,
            file_hash: processed.hash,
            original_filename: file.filename,
            mime_type: mimeType,
            size_bytes: file.size,
            width: processed.width,
            height: processed.height,
            thumbnail_blurhash: processed.blurhash,
            document_category: getFileCategory(mimeType) === 'video' ? 'video' : null,
            ocr_status: 'pending',
            llm_status: 'skipped',
            // For files that can't have thumbnails, mark as complete immediately
            thumbnail_status: canThumbnail ? 'pending' : 'complete',
            // The thumbnail step queues the transcode; until then the video is 'pending', which is what the backfill looks for.
            transcode_status: getFileCategory(mimeType) === 'video' ? 'pending' : 'skipped',
            processing_lane: lane,
        };

        const document = conflictStrategy === 'keep_both' ? await this.insertUnderFreeName(newDocument) : await this.insertDocument(db, newDocument);

        // Copy photo_metadata from source document (for save-as-copy from image editor)
        if (copyMetadataFromDocumentId) {
            // Not excludeTrashed: with the replace strategy the source document was trashed just above.
            const sourceDoc = await db
                .selectFrom('documents')
                .select('id')
                .where('id', '=', copyMetadataFromDocumentId)
                .where('user_id', '=', userId)
                .executeTakeFirst();

            if (sourceDoc) {
                const sourceMetadata = await db
                    .selectFrom('photo_metadata')
                    .select([
                        'latitude',
                        'longitude',
                        'country',
                        'city',
                        'district',
                        'place_version',
                        'taken_at',
                        'taken_at_offset',
                        'camera_make',
                        'camera_model',
                        'lens_model',
                        'iso',
                        'f_number',
                        'exposure_time',
                        'focal_length',
                        'focal_length_35mm',
                        'flash_fired',
                    ])
                    .where('document_id', '=', copyMetadataFromDocumentId)
                    .executeTakeFirst();
                const exifValues = toPhotoMetadataValues(
                    sourceMetadata && {
                        latitude: sourceMetadata.latitude,
                        longitude: sourceMetadata.longitude,
                        city: sourceMetadata.city,
                        district: sourceMetadata.district,
                        placeVersion: sourceMetadata.place_version,
                        country: sourceMetadata.country,
                        takenAt: sourceMetadata.taken_at,
                        takenAtOffset: sourceMetadata.taken_at_offset,
                        cameraMake: sourceMetadata.camera_make,
                        cameraModel: sourceMetadata.camera_model,
                        lensModel: sourceMetadata.lens_model,
                        iso: sourceMetadata.iso,
                        fNumber: sourceMetadata.f_number,
                        exposureTime: sourceMetadata.exposure_time,
                        focalLength: sourceMetadata.focal_length,
                        focalLength35mm: sourceMetadata.focal_length_35mm,
                        flashFired: sourceMetadata.flash_fired,
                        // The edited file has its own orientation and size, not the original's.
                        orientation: null,
                        pixelWidth: null,
                        pixelHeight: null,
                    },
                );

                if (exifValues) {
                    await db
                        .insertInto('photo_metadata')
                        .values({ document_id: document.id, ...exifValues })
                        .execute();
                }
            }
        }

        // Create processing jobs and enqueue to BullMQ
        const createdJobs: Array<{ id: string; job_type: string; status: string; target_id: string }> = [];

        // OCR job - create for all files (will be skipped by worker if not applicable)
        const ocrJob: NewProcessingJob = {
            user_id: userId,
            job_type: 'ocr',
            target_type: 'document',
            target_id: document.id,
            status: 'pending',
            priority: 0,
        };

        const createdOcrJob = await db
            .insertInto('processing_jobs')
            .values(ocrJob)
            .returning(['id', 'job_type', 'status', 'target_id'])
            .executeTakeFirstOrThrow();

        createdJobs.push(createdOcrJob);

        await addOcrJob(
            {
                documentId: document.id,
                userId,
                sessionId,
                filePath: document.file_path,
            },
            createdOcrJob.id,
        );

        // Thumbnail job - only create if file type supports thumbnails
        if (canThumbnail) {
            const thumbnailJob: NewProcessingJob = {
                user_id: userId,
                job_type: 'thumbnail',
                target_type: 'document',
                target_id: document.id,
                status: 'pending',
                priority: 10, // Thumbnails have higher priority
            };

            const createdThumbnailJob = await db
                .insertInto('processing_jobs')
                .values(thumbnailJob)
                .returning(['id', 'job_type', 'status', 'target_id'])
                .executeTakeFirstOrThrow();

            createdJobs.push(createdThumbnailJob);

            await addThumbnailJob(
                {
                    documentId: document.id,
                    userId,
                    sessionId,
                    filePath: document.file_path,
                },
                createdThumbnailJob.id,
            );
        }

        return {
            document,
            jobs: createdJobs,
        };
    }

    /**
     * Replace a document's file (for image editor save-overwrite).
     * Deletes old file and thumbnails, stores new file, updates document record, queues OCR + thumbnail jobs.
     * Photo metadata is preserved (OCR worker won't overwrite when edited file has no EXIF).
     */
    async replaceDocumentFile(documentId: string, userId: string, file: UploadedFile): Promise<Document> {
        const document = await this.getDocument(documentId, userId);

        if (!document) {
            throw new Error('Document not found');
        }

        const userContext = await this.storageService.getUserStorageContext(userId);
        const mimeType = correctMimeType(file.filename, file.mimetype);
        const processed = await this.storageService.processAndStoreFile(file, mimeType, userContext);
        const canThumbnail = canGenerateThumbnail(mimeType, file.filename);

        // Delete old file and thumbnails from storage (refcount-safe; skip when the
        // new content hashed to the same object we'd be deleting)
        try {
            if (document.file_path !== processed.storagePath) {
                await this.deleteDocumentFiles(document, userId);
            }
        } catch (err) {
            console.error('Failed to delete old files from storage:', err);
        }

        // Delete existing processing jobs
        await db.deleteFrom('processing_jobs').where('target_type', '=', 'document').where('target_id', '=', documentId).execute();

        // Update document record
        const updated = await db
            .updateTable('documents')
            .set({
                file_path: processed.storagePath,
                file_hash: processed.hash,
                size_bytes: file.size,
                width: processed.width,
                height: processed.height,
                thumbnail_blurhash: processed.blurhash,
                thumbnail_paths: null,
                ocr_status: 'pending',
                thumbnail_status: canThumbnail ? 'pending' : 'complete',
                transcode_status: getFileCategory(mimeType) === 'video' ? 'pending' : 'skipped',
                updated_at: new Date(),
            })
            .where('id', '=', documentId)
            .where('user_id', '=', userId)
            .returningAll()
            .executeTakeFirstOrThrow();

        const sessionId = randomUUID();

        // Saving over a file is something its owner did and is waiting on.
        await promoteToNormal(documentId);

        // Create and enqueue OCR job
        const ocrJob = await db
            .insertInto('processing_jobs')
            .values({
                user_id: userId,
                job_type: 'ocr',
                target_type: 'document',
                target_id: documentId,
                status: 'pending',
                priority: 0,
            })
            .returning(['id', 'job_type', 'status', 'target_id'])
            .executeTakeFirstOrThrow();

        await addOcrJob(
            {
                documentId,
                userId,
                sessionId,
                filePath: updated.file_path,
            },
            ocrJob.id,
        );

        // Create and enqueue thumbnail job
        if (canThumbnail) {
            const thumbnailJob = await db
                .insertInto('processing_jobs')
                .values({
                    user_id: userId,
                    job_type: 'thumbnail',
                    target_type: 'document',
                    target_id: documentId,
                    status: 'pending',
                    priority: 10,
                })
                .returning(['id', 'job_type', 'status', 'target_id'])
                .executeTakeFirstOrThrow();

            await addThumbnailJob(
                {
                    documentId,
                    userId,
                    sessionId,
                    filePath: updated.file_path,
                },
                thumbnailJob.id,
            );
        }

        return updated;
    }

    /**
     * Get document by ID (scoped to user)
     */
    async getDocument(id: string, userId: string): Promise<Document | undefined> {
        return excludeTrashed(db.selectFrom('documents').selectAll().where('id', '=', id).where('user_id', '=', userId), '').executeTakeFirst();
    }

    /**
     * Get documents in a folder (scoped to user)
     */
    async getDocumentsInFolder(userId: string, folderId: string | null, limit = 20, offset = 0): Promise<{ documents: Document[]; total: number }> {
        const query = excludeTrashed(
            db
                .selectFrom('documents')
                .selectAll()
                .where('user_id', '=', userId)
                .$if(folderId === null, (qb) => qb.where('folder_id', 'is', null))
                .$if(folderId !== null, (qb) => qb.where('folder_id', '=', folderId!)),
            '',
        );

        const [documents, countResult] = await Promise.all([
            query.orderBy('created_at', 'desc').limit(limit).offset(offset).execute(),
            excludeTrashed(
                db
                    .selectFrom('documents')
                    .where('user_id', '=', userId)
                    .$if(folderId === null, (qb) => qb.where('folder_id', 'is', null))
                    .$if(folderId !== null, (qb) => qb.where('folder_id', '=', folderId!)),
                '',
            )
                .select(db.fn.countAll().as('count'))
                .executeTakeFirst(),
        ]);

        return {
            documents,
            total: Number(countResult?.count ?? 0),
        };
    }
}

// Singleton instance
let uploadServiceInstance: UploadService | null = null;

export function getUploadService(): UploadService {
    if (!uploadServiceInstance) {
        uploadServiceInstance = new UploadService();
    }

    return uploadServiceInstance;
}
