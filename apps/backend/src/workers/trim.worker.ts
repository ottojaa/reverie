import { AppError, EDIT_CONFLICT_JOB_CODE } from '@reverie/shared';
import { Job, Worker } from 'bullmq';
import { spawn } from 'child_process';
import { mkdir, mkdtemp, rm, stat } from 'fs/promises';
import { join } from 'path';
import { db } from '../db/kysely';
import type { Document } from '../db/schema';
import { NonRetryableJobError } from '../jobs/job.types';
import { QUEUE_CONCURRENCY, QUEUE_NAMES } from '../queues/queue.config';
import { getRedisConnectionOptions } from '../queues/redis';
import type { TrimJobData, TrimJobResult } from '../queues/trim.queue';
import { excludeTrashed } from '../services/privacy';
import { getUploadService } from '../services/upload.service';
import { hasTrimJobRow } from '../services/video-trim-jobs';
import { swapInTrim } from '../services/video-trim-swap';
import { getFileCategory, getStorageService } from '../services/storage.service';
import { getUploadTempDir, hashFile, type UploadedFile } from '../utils/upload-files';
import { createWorkerLogger, processJobWithTracking } from './worker.utils';

const logger = createWorkerLogger('Trim');

const VIDEO_EXTENSIONS = new Set(['.mp4', '.webm', '.mov', '.avi', '.mkv', '.m4v']);

function isVideoDocument(mimeType: string, filename: string): boolean {
    if (getFileCategory(mimeType) === 'video') return true;

    const ext = filename.toLowerCase().slice(filename.lastIndexOf('.'));

    return VIDEO_EXTENSIONS.has(ext);
}

/**
 * Cuts a video with FFmpeg stream copy (fast, no re-encode). A stream copy can only start on a keyframe, so the cut
 * begins on the keyframe at or before `startSeconds` (up to a few seconds early) and ends where the copied packets end.
 * `+faststart` moves the index to the front so the cut plays before it has been fully downloaded.
 */
async function trimVideoWithFfmpeg(inputPath: string, outputPath: string, startSeconds: number, endSeconds: number): Promise<void> {
    const args = [
        '-ss',
        String(startSeconds),
        '-i',
        inputPath,
        '-to',
        String(endSeconds - startSeconds),
        '-c',
        'copy',
        '-movflags',
        '+faststart',
        '-y',
        outputPath,
    ];

    const ffmpeg = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });

    const stderrChunks: Buffer[] = [];
    ffmpeg.stderr?.on('data', (chunk: Buffer) => stderrChunks.push(chunk));

    await new Promise<void>((resolve, reject) => {
        ffmpeg.on('error', (err) => reject(err));
        ffmpeg.on('close', (code) => {
            if (code === 0) resolve();
            else reject(new Error(`ffmpeg exited ${code}: ${Buffer.concat(stderrChunks).toString('utf8').slice(-500)}`));
        });
    });
}

/** The web's trim (no recipe): a copy beside the video, or the video replaced in place. */
async function finishLegacy(job: Job<TrimJobData>, document: Document, trimmed: UploadedFile): Promise<TrimJobResult> {
    const { documentId, userId, saveAsCopy, sessionId } = job.data;

    if (saveAsCopy) return finishCopy(job, document, trimmed);

    try {
        await getUploadService().replaceDocumentFile(documentId, userId, trimmed);
    } catch (err) {
        // The video was trimmed through its edit after this request was made: retrying cannot change that.
        if (err instanceof AppError && err.statusCode === 409) throw new NonRetryableJobError(err.message, EDIT_CONFLICT_JOB_CODE);

        throw err;
    }

    logger.info('Trim job completed (overwrite)', { documentId, sessionId });

    return {};
}

/** A new plain document beside the video, cut from the file the job cut; the metadata is copied as the web's copy does. */
async function finishCopy(job: Job<TrimJobData>, document: Document, trimmed: UploadedFile): Promise<TrimJobResult> {
    const { documentId, userId, sessionId } = job.data;

    // A revert cancels the trims in line, a copy among them.
    if (job.id && !(await hasTrimJobRow(job.id))) return { skipped: true };

    // The copy goes beside the original: into its folder, or to the top level.
    const result = await getUploadService().uploadFiles([trimmed], userId, document.folder_id ?? undefined, sessionId, 'keep_both', documentId);
    const newDoc = result.documents[0];

    if (!newDoc) throw new NonRetryableJobError('Failed to create new document');

    logger.info('Trim job completed (copy)', { documentId, newDocumentId: newDoc.id });

    return { newDocumentId: newDoc.id };
}

function finishEdit(job: Job<TrimJobData>, trimmed: UploadedFile): Promise<TrimJobResult> {
    const { documentId, userId, recipe, baseFileHash } = job.data;

    if (!job.id || !recipe || !baseFileHash) throw new NonRetryableJobError('Trim job without its recipe: ' + String(job.id));

    return swapInTrim({ jobId: job.id, documentId, userId, trimmed, recipe, baseFileHash });
}

async function loadTrimTarget(job: Job<TrimJobData>): Promise<Document> {
    const { documentId, userId, start, end } = job.data;
    const document = await excludeTrashed(
        db.selectFrom('documents').selectAll().where('id', '=', documentId).where('user_id', '=', userId),
        '',
    ).executeTakeFirst();

    if (!document) throw new NonRetryableJobError(`Document ${documentId} not found`);

    if (!isVideoDocument(document.mime_type, document.original_filename)) throw new NonRetryableJobError('Document is not a video');

    if (start >= end || start < 0 || end <= 0) throw new NonRetryableJobError('Invalid trim range: start must be less than end');

    return document;
}

/** Cuts the video a trim job asks for and finishes it as its mode says. Exported so tests can run a job without Redis. */
export async function processTrimJob(job: Job<TrimJobData>): Promise<TrimJobResult> {
    const { documentId, start, end, saveAsCopy } = job.data;
    const mode = job.data.mode ?? 'legacy';
    const storageService = getStorageService();

    logger.info('Processing trim job', { documentId, start, end, saveAsCopy, mode });

    const document = await loadTrimTarget(job);
    // A recipe is on the original's timeline, so it is cut from the original; the web's seconds are on the shown file's.
    const sourcePath = mode === 'legacy' ? document.file_path : (document.original_file_path ?? document.file_path);
    const ext = document.original_filename.slice(document.original_filename.lastIndexOf('.'));

    // Work on files, not buffers: videos can be many GB. The output goes in the upload temp dir (same
    // filesystem as local storage) so storing the trimmed video is a rename rather than a copy.
    const uploadTempDir = getUploadTempDir();
    await mkdir(uploadTempDir, { recursive: true });
    const tmpDir = await mkdtemp(join(uploadTempDir, 'trim-'));
    const outputPath = join(tmpDir, `output${ext}`);
    let input: Awaited<ReturnType<typeof storageService.getLocalFilePath>> | undefined;

    try {
        input = await storageService.getLocalFilePath(sourcePath, ext);
        await trimVideoWithFfmpeg(input.path, outputPath, start, end);

        const trimmed: UploadedFile = {
            tempPath: outputPath,
            size: (await stat(outputPath)).size,
            hash: await hashFile(outputPath),
            filename: document.original_filename,
            mimetype: document.mime_type,
        };

        if (mode === 'edit') return await finishEdit(job, trimmed);

        if (mode === 'copy') return await finishCopy(job, document, trimmed);

        return await finishLegacy(job, document, trimmed);
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);

        if (msg.includes('ffmpeg')) {
            throw new NonRetryableJobError(`FFmpeg failed: ${msg}`);
        }

        throw err;
    } finally {
        await input?.cleanup().catch(() => {});
        await rm(tmpDir, { recursive: true, force: true }).catch(() => {});
    }
}

export function createTrimWorker(): Worker<TrimJobData, TrimJobResult> {
    const worker = new Worker<TrimJobData, TrimJobResult>(QUEUE_NAMES.TRIM, async (job) => processJobWithTracking(job, processTrimJob), {
        connection: getRedisConnectionOptions(),
        concurrency: QUEUE_CONCURRENCY[QUEUE_NAMES.TRIM],
    });

    worker.on('completed', (job) => {
        logger.info('Job completed', { jobId: job.id });
    });

    worker.on('failed', (job, error) => {
        logger.error('Job failed', error, { jobId: job?.id });
    });

    worker.on('error', (error) => {
        logger.error('Worker error', error);
    });

    logger.info('Trim worker started', { concurrency: QUEUE_CONCURRENCY[QUEUE_NAMES.TRIM] });

    return worker;
}
