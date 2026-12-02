import { THUMBNAIL_SIZES, VIDEO_POSTER_FRAME_SECONDS } from '@reverie/shared';
import { encode } from 'blurhash';
import { Job, Worker, type Processor } from 'bullmq';
import { spawn } from 'child_process';
import sharp from 'sharp';
import { db } from '../db/kysely';
import { NonRetryableJobError } from '../jobs/job.types';
import { toCaptureSourcePath } from '../media/media-read';
import { saveVideoProbe } from '../media/video-metadata.repository';
import { probeVideoFile, toVideoExtension, type VideoProbe } from '../media/video-probe';
import { enqueueImageEmbedding } from '../embeddings/enqueue';
import { queueTranscode } from '../transcode/queue-transcode';
import { decodeTextForPreview } from '../ocr/text-extractor';
import { convertOfficeToPdf } from '../services/office-convert';
import { QUEUE_NAMES } from '../queues/queue.config';
import { getBackgroundThumbnailQueue, getThumbnailQueue, type ThumbnailJobData, type ThumbnailJobResult } from '../queues/thumbnail.queue';
import { assertFitsInMemory, getStorageService } from '../services/storage.service';
import { getThumbnailStrategy } from '../services/thumbnail-strategy';
import { heldWhileNormalBusy } from './background-hold';
import { logJobOutcomes, startWorker } from './start-worker';
import { createWorkerLogger, processJobWithTracking, publishJobProgress } from './worker.utils';

const logger = createWorkerLogger('Thumbnail');

/**
 * Render first page of PDF to PNG buffer using pdf-to-img
 */
async function renderPdfFirstPage(pdfBuffer: Buffer): Promise<Buffer> {
    // pdf-to-img is ESM-only, use dynamic import
    const { pdf } = await import('pdf-to-img');

    // Convert buffer to data URL for pdf-to-img
    const dataUrl = `data:application/pdf;base64,${pdfBuffer.toString('base64')}`;

    const document = await pdf(dataUrl, { scale: 2 });

    // Get first page
    const firstPage = await document.getPage(1);

    if (!firstPage) {
        throw new NonRetryableJobError('PDF has no pages');
    }

    return firstPage;
}

/**
 * Extract a single frame from a video file using ffmpeg, and probe its technical facts (duration, codecs,
 * rotation, place and date tags) with ffprobe (both must be on PATH — they ship together). The probe is a
 * best-effort extra: a probe failure yields null rather than failing the whole thumbnail job.
 * Works on a file path so videos of any size are never loaded into memory.
 */
async function renderVideoFrame(inputPath: string): Promise<{ frame: Buffer; probe: VideoProbe | null }> {
    try {
        const chunks: Buffer[] = [];
        // Grab the poster frame at the shared offset so the client's video open can park its first
        // rendered frame on the same frame (see VIDEO_POSTER_FRAME_MS).
        const ffmpeg = spawn('ffmpeg', ['-ss', VIDEO_POSTER_FRAME_SECONDS, '-i', inputPath, '-vframes', '1', '-f', 'image2', 'pipe:1', '-y'], {
            stdio: ['ignore', 'pipe', 'pipe'],
        });

        ffmpeg.stdout?.on('data', (chunk: Buffer) => chunks.push(chunk));

        const stderrChunks: Buffer[] = [];
        ffmpeg.stderr?.on('data', (chunk: Buffer) => stderrChunks.push(chunk));

        await new Promise<void>((resolve, reject) => {
            ffmpeg.on('error', (err) => reject(err));
            ffmpeg.on('close', (code) => {
                if (code === 0) resolve();
                else reject(new Error(`ffmpeg exited ${code}: ${Buffer.concat(stderrChunks).toString('utf8').slice(-500)}`));
            });
        });

        const out = Buffer.concat(chunks);

        if (out.length === 0) {
            throw new NonRetryableJobError('ffmpeg produced no output');
        }

        const probe = await probeVideoFile(inputPath).catch(() => null);

        return { frame: out, probe };
    } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        throw new NonRetryableJobError(`ffmpeg not found or failed to extract video frame: ${msg}`);
    }
}

// Text-preview page layout (portrait, ~letter aspect). Rendered as SVG then rasterised.
const TEXT_PREVIEW = { width: 800, height: 1035, padding: 40, headerHeight: 56, bodyFontSize: 15, lineHeight: 21, maxCharsPerLine: 92 } as const;

function escapeXml(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/**
 * Render the first screenful of a text/code file as a document-preview PNG. Uses an SVG
 * composed of one <text> per line, rasterised by sharp (needs a monospace font available
 * via fontconfig — see Dockerfile.ocr-base).
 */
async function renderTextPreview(text: string, filename: string): Promise<Buffer> {
    const { width, height, padding, headerHeight, bodyFontSize, lineHeight, maxCharsPerLine } = TEXT_PREVIEW;
    const bodyTop = headerHeight + 34;
    const maxLines = Math.max(1, Math.floor((height - bodyTop - padding) / lineHeight));

    // Normalise newlines, expand tabs, drop control chars that would break the SVG, clip to page.
    const normalized = text
        .replace(/\r\n?/g, '\n')
        .replace(/\t/g, '    ')
        // Intentionally match control chars — they would produce invalid SVG markup.
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '');

    const bodyLines = normalized
        .split('\n')
        .slice(0, maxLines)
        .map((line, i) => {
            const clipped = line.length > maxCharsPerLine ? line.slice(0, maxCharsPerLine) : line;
            const y = bodyTop + i * lineHeight;

            // A single space keeps a blank line from collapsing its baseline.
            return `<text x="${padding}" y="${y}" fill="#374151" font-size="${bodyFontSize}" xml:space="preserve">${escapeXml(clipped) || ' '}</text>`;
        })
        .join('');

    const headerName = filename.length > 48 ? filename.slice(0, 47) + '…' : filename;

    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#ffffff"/>
  <rect width="${width}" height="${headerHeight}" fill="#f3f4f6"/>
  <rect y="${headerHeight}" width="${width}" height="2" fill="#6366f1"/>
  <g font-family="'DejaVu Sans Mono','Liberation Mono','Menlo','Consolas',monospace">
    <text x="${padding}" y="${Math.round(headerHeight / 2) + 6}" fill="#111827" font-size="18" font-weight="600">${escapeXml(headerName)}</text>
    ${bodyLines}
  </g>
</svg>`;

    return sharp(Buffer.from(svg)).png().toBuffer();
}

/**
 * Produce the raster image (and its natural dimensions) that thumbnails are generated
 * from, routed by the shared thumbnail strategy. The upload gate only enqueues a job when
 * the strategy is thumbnailable, so `none` should never reach here.
 */
async function getImageBuffer(
    storageService: ReturnType<typeof getStorageService>,
    filePath: string,
    mimeType: string,
    filename: string,
    sizeBytes: number,
): Promise<{ imageBuffer: Buffer; originalDimensions: { width: number; height: number }; durationSeconds: number | null; videoProbe: VideoProbe | null }> {
    const strategy = getThumbnailStrategy(mimeType, filename);

    if (strategy === 'video') {
        // Videos can be many GB: hand ffmpeg a file path instead of reading the video into memory
        const localFile = await storageService.getLocalFilePath(filePath, toVideoExtension(mimeType));

        try {
            const { frame, probe } = await renderVideoFrame(localFile.path);
            const metadata = await sharp(frame).metadata();

            if (!metadata.width || !metadata.height) {
                throw new NonRetryableJobError('Could not get video frame dimensions');
            }

            return {
                imageBuffer: frame,
                originalDimensions: { width: metadata.width, height: metadata.height },
                durationSeconds: probe?.durationSeconds ?? null,
                videoProbe: probe,
            };
        } finally {
            await localFile.cleanup().catch(() => {});
        }
    }

    // Everything else is decoded in memory
    try {
        assertFitsInMemory(sizeBytes, 'generate a preview for');
    } catch (err) {
        throw new NonRetryableJobError(err instanceof Error ? err.message : String(err));
    }

    const fileBuffer = await storageService.readFile(filePath);

    if (strategy === 'pdf' || strategy === 'office') {
        const pdfBuffer = strategy === 'office' ? await convertOfficeToPdf(fileBuffer, filename) : fileBuffer;
        const pngBuffer = await renderPdfFirstPage(pdfBuffer);
        const metadata = await sharp(pngBuffer).metadata();

        if (!metadata.width || !metadata.height) {
            throw new NonRetryableJobError('Could not get PDF page dimensions');
        }

        return { imageBuffer: pngBuffer, originalDimensions: { width: metadata.width, height: metadata.height }, durationSeconds: null, videoProbe: null };
    }

    if (strategy === 'text') {
        const pngBuffer = await renderTextPreview(decodeTextForPreview(fileBuffer), filename);
        const metadata = await sharp(pngBuffer).metadata();

        if (!metadata.width || !metadata.height) {
            throw new NonRetryableJobError('Could not render text preview');
        }

        return { imageBuffer: pngBuffer, originalDimensions: { width: metadata.width, height: metadata.height }, durationSeconds: null, videoProbe: null };
    }

    // Images: use the original buffer directly.
    const metadata = await sharp(fileBuffer).metadata();

    if (!metadata.width || !metadata.height) {
        throw new NonRetryableJobError('Could not read image dimensions');
    }

    return { imageBuffer: fileBuffer, originalDimensions: { width: metadata.width, height: metadata.height }, durationSeconds: null, videoProbe: null };
}

/**
 * Process a thumbnail generation job
 */
async function processThumbnailJob(job: Job<ThumbnailJobData>): Promise<ThumbnailJobResult> {
    const { documentId, filePath } = job.data;
    const storageService = getStorageService();

    logger.info('Processing thumbnail job', { documentId, filePath });

    // Verify document exists
    const document = await db.selectFrom('documents').selectAll().where('id', '=', documentId).executeTakeFirst();

    if (!document) {
        throw new NonRetryableJobError(`Document ${documentId} not found`);
    }

    await publishJobProgress(job.id!, 10, documentId, job.data.sessionId, job.data.userId);

    // Get image buffer based on file type (renders PDF/office/text/video frame as needed)
    const { imageBuffer, originalDimensions, durationSeconds, videoProbe } = await getImageBuffer(
        storageService,
        filePath,
        document.mime_type,
        document.original_filename,
        Number(document.size_bytes),
    );

    await publishJobProgress(job.id!, 30, documentId, job.data.sessionId, job.data.userId);

    // Generate thumbnails in parallel
    const thumbnailPromises = Object.entries(THUMBNAIL_SIZES).map(async ([size, width]) => {
        const resized = await sharp(imageBuffer).resize(width, null, { fit: 'inside', withoutEnlargement: true }).webp({ quality: 90 }).toBuffer();

        // Store thumbnail
        const thumbnailPath = `thumbnails/${documentId}/${size}.webp`;
        await storageService.writeFile(thumbnailPath, resized);

        return { size, path: thumbnailPath, bytes: resized.length };
    });

    const thumbnails = await Promise.all(thumbnailPromises);
    const totalThumbnailSize = thumbnails.reduce((sum, t) => sum + t.bytes, 0);
    await storageService.updateStorageUsage(document.user_id, totalThumbnailSize);

    await publishJobProgress(job.id!, 70, documentId, job.data.sessionId, job.data.userId);

    // Generate blurhash from smallest thumbnail
    const smallThumbnailBuffer = await sharp(imageBuffer).resize(32, 32, { fit: 'inside' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });

    const blurhash = encode(new Uint8ClampedArray(smallThumbnailBuffer.data), smallThumbnailBuffer.info.width, smallThumbnailBuffer.info.height, 4, 3);

    await publishJobProgress(job.id!, 90, documentId, job.data.sessionId, job.data.userId);

    // Build result
    const paths = thumbnails.reduce(
        (acc, { size, path }) => {
            acc[size as keyof typeof THUMBNAIL_SIZES] = path;

            return acc;
        },
        {} as { sm: string; md: string; lg: string },
    );

    const result: ThumbnailJobResult = {
        blurhash,
        paths,
        originalDimensions,
    };

    // Update document with thumbnail info
    await db
        .updateTable('documents')
        .set({
            thumbnail_status: 'complete',
            thumbnail_blurhash: blurhash,
            thumbnail_paths: paths,
            width: originalDimensions.width,
            height: originalDimensions.height,
            duration_seconds: durationSeconds,
        })
        .where('id', '=', documentId)
        .execute();

    // The video's technical facts, place and date. Not worth failing the thumbnail for: the embed backfill reads any video this misses.
    if (videoProbe) {
        await saveVideoProbe(db, documentId, await probeForCaptureFacts(storageService, document, videoProbe)).catch((error: unknown) =>
            logger.warn('Could not store video metadata', { documentId, error: error instanceof Error ? error.message : String(error) }),
        );
    }

    // Every image, private ones included, is embedded from its thumbnail rendition (local only).
    if (document.mime_type.startsWith('image/')) await enqueueImageEmbedding(documentId);

    // Every video gets its HLS ladder, after the thumbnail so the poster and the probe are never waiting on an encode. Best effort: a miss stays 'pending' for the backfill.
    if (document.mime_type.startsWith('video/')) await queueTranscode(db, documentId, document.user_id);

    logger.info('Thumbnail job completed', {
        documentId,
        mimeType: document.mime_type,
        blurhash: blurhash.substring(0, 10) + '...',
    });

    return result;
}

/**
 * The probe whose facts are stored for the video: the shown file's, or, when the video was trimmed, the original's
 * (see `toCaptureSourcePath`). Duration and the poster still follow the shown file. An original that cannot be probed
 * falls back to the shown file's probe rather than losing the facts altogether.
 */
async function probeForCaptureFacts(
    storageService: ReturnType<typeof getStorageService>,
    document: { file_path: string; original_file_path: string | null; mime_type: string },
    shownProbe: VideoProbe,
): Promise<VideoProbe> {
    const sourcePath = toCaptureSourcePath(document);

    if (sourcePath === document.file_path) return shownProbe;

    const localFile = await storageService.getLocalFilePath(sourcePath, toVideoExtension(document.mime_type));

    try {
        return await probeVideoFile(localFile.path);
    } catch {
        return shownProbe;
    } finally {
        await localFile.cleanup().catch(() => {});
    }
}

async function runTrackedThumbnailJob(job: Job<ThumbnailJobData>): Promise<ThumbnailJobResult> {
    return processJobWithTracking(job, processThumbnailJob);
}

/**
 * Mark the document's thumbnail as failed once retries are exhausted (or the error is non-retryable) so clients stop
 * showing a "processing" state and fall back to the file-type icon. The worker.utils tracker only updates the job row.
 */
function markThumbnailFailedWhenFinal(job: Job<ThumbnailJobData> | undefined, error: Error): void {
    if (!job) return;

    const maxAttempts = job.opts.attempts ?? 1;
    const isTerminal = error?.name === 'NonRetryableJobError' || job.attemptsMade >= maxAttempts;

    if (!isTerminal) return;

    db.updateTable('documents')
        .set({ thumbnail_status: 'failed' })
        .where('id', '=', job.data.documentId)
        .execute()
        .catch((err) => logger.error('Failed to mark thumbnail_status=failed', err instanceof Error ? err : undefined, { documentId: job.data.documentId }));
}

type ThumbnailQueueName = typeof QUEUE_NAMES.THUMBNAIL | typeof QUEUE_NAMES.THUMBNAIL_BACKGROUND;

function startThumbnailWorker(
    queueName: ThumbnailQueueName,
    processor: Processor<ThumbnailJobData, ThumbnailJobResult>,
): Worker<ThumbnailJobData, ThumbnailJobResult> {
    const worker = startWorker(queueName, processor, { label: 'Thumbnail', logger });

    logJobOutcomes(worker, logger);
    worker.on('failed', markThumbnailFailedWhenFinal);

    return worker;
}

/**
 * Create and start the thumbnail worker
 */
export function createThumbnailWorker(): Worker<ThumbnailJobData, ThumbnailJobResult> {
    return startThumbnailWorker(QUEUE_NAMES.THUMBNAIL, runTrackedThumbnailJob);
}

/** Runs background documents' thumbnails, and starts none while a normal document's thumbnail is waiting or running. */
export function createBackgroundThumbnailWorker(): Worker<ThumbnailJobData, ThumbnailJobResult> {
    const processor = heldWhileNormalBusy(getThumbnailQueue, getBackgroundThumbnailQueue, runTrackedThumbnailJob);

    return startThumbnailWorker(QUEUE_NAMES.THUMBNAIL_BACKGROUND, processor);
}

// Run as standalone if executed directly
if (require.main === module) {
    createThumbnailWorker();
    createBackgroundThumbnailWorker();
}
