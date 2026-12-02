import { FILMSTRIP_FRAME_HEIGHT, ValidationError } from '@reverie/shared';
import { spawn } from 'child_process';
import type { Document } from '../db/schema';
import { toVideoExtension } from '../media/video-probe';
import { getStorageService } from './storage.service';

/**
 * The strip of evenly spaced frames the trimmer shows behind its handles. It is always a picture of the ORIGINAL
 * video, so it does not change when the video is trimmed again. Strips are small and cheap to cut but not free
 * (one ffmpeg per strip), so the last few are kept in memory; nothing is written to storage, so there is nothing to
 * clean up when a video is trimmed, reverted or deleted.
 */

const CACHE_SIZE = 32;

/** Promises, so two requests for the same strip share one ffmpeg run. Oldest entry first. */
const cache = new Map<string, Promise<Buffer>>();

/** The file a strip is cut from, and its length in seconds. */
export function toFilmstripSource(document: Document): { path: string; durationSeconds: number | null } {
    return {
        path: document.original_file_path ?? document.file_path,
        durationSeconds: document.original_duration_seconds ?? document.duration_seconds,
    };
}

/** Frame `index` of `count` is taken in the middle of its slice of the video, so the first and last frames are never black fades. */
export function toFrameSeconds(index: number, count: number, durationSeconds: number): number {
    return ((index + 0.5) / count) * durationSeconds;
}

/**
 * One ffmpeg run: every frame is its own fast-seeked input, scaled to the strip's height, and the frames are laid side by side.
 * Each input decodes on one thread: every input is open at once, and with ffmpeg's default of a thread per core each of
 * them keeps a pool of frame buffers, which made a 10-frame strip of a 30-minute 4K HEVC video peak at 3.5 GB (1.7 GB
 * with one thread, and faster, since only one frame is wanted from each).
 */
export function toFfmpegArgs(path: string, count: number, durationSeconds: number): string[] {
    const inputs = Array.from({ length: count }, (_, i) => ['-threads', '1', '-ss', toFrameSeconds(i, count, durationSeconds).toFixed(3), '-i', path]).flat();
    const scaled = Array.from({ length: count }, (_, i) => `[${i}:v:0]scale=-2:${FILMSTRIP_FRAME_HEIGHT}[f${i}]`).join(';');
    const joined = count === 1 ? '[f0]null[strip]' : `${Array.from({ length: count }, (_, i) => `[f${i}]`).join('')}hstack=inputs=${count}[strip]`;

    return ['-v', 'error', ...inputs, '-filter_complex', `${scaled};${joined}`, '-map', '[strip]', '-frames:v', '1', '-q:v', '5', '-f', 'mjpeg', 'pipe:1'];
}

function runFfmpeg(args: string[]): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        const ffmpeg = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] });
        const out: Buffer[] = [];
        const err: Buffer[] = [];

        ffmpeg.stdout.on('data', (chunk: Buffer) => out.push(chunk));
        ffmpeg.stderr.on('data', (chunk: Buffer) => err.push(chunk));
        ffmpeg.on('error', reject);
        ffmpeg.on('close', (code) => {
            if (code === 0 && out.length > 0) return resolve(Buffer.concat(out));

            reject(new Error(`ffmpeg exited ${code}: ${Buffer.concat(err).toString('utf8').slice(-500)}`));
        });
    });
}

async function cutStrip(document: Document, count: number): Promise<Buffer> {
    const { path, durationSeconds } = toFilmstripSource(document);

    if (durationSeconds === null || durationSeconds <= 0) throw new ValidationError('The length of this video is not known yet');

    const local = await getStorageService().getLocalFilePath(path, toVideoExtension(document.original_mime_type ?? document.mime_type));

    try {
        return await runFfmpeg(toFfmpegArgs(local.path, count, durationSeconds));
    } finally {
        await local.cleanup().catch(() => {});
    }
}

/** The JPEG strip of `count` frames of the document's original video. */
export function fetchFilmstrip(document: Document, count: number): Promise<Buffer> {
    const key = `${document.original_file_hash ?? document.file_hash}:${count}`;
    const cached = cache.get(key);

    if (cached) return cached;

    const strip = cutStrip(document, count);

    cache.set(key, strip);
    strip.catch(() => cache.delete(key));

    for (const oldest of cache.keys()) {
        if (cache.size <= CACHE_SIZE) break;

        cache.delete(oldest);
    }

    return strip;
}
