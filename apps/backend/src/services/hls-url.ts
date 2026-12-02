import { env } from '../config/env';
import { db } from '../db/kysely';
import { findTranscodeSet } from '../transcode/repository';
import { getStorage, LocalStorageProvider } from '../storage';
import { isFileHash, toHlsUrl } from '../storage/hls-token';
import type { JobStatus } from '../db/schema';

/**
 * The signed URL of a video's HLS master playlist, or null when the client should play the original: the video has no
 * complete set of renditions yet, or storage is not local (an S3 presigned URL cannot cover a playlist's relative
 * segment URLs). The caller has already applied the file-URL rules (owner, unlocked folder, not trashed), and the
 * token lives as long as a file URL does.
 */
export function buildHlsMasterUrl(document: { file_hash: string; transcode_status: JobStatus }): string | null {
    if (document.transcode_status !== 'complete') return null;

    return toMasterUrl(document.file_hash);
}

/**
 * The master playlist URL of a trimmed video's original, or null when the original has no complete set. The set is
 * looked up by the original's own hash: the document's `transcode_status` describes the shown cut, which has its own
 * set to encode after a save.
 */
export async function buildOriginalHlsMasterUrl(originalFileHash: string): Promise<string | null> {
    if (!(await findTranscodeSet(db, originalFileHash))) return null;

    return toMasterUrl(originalFileHash);
}

function toMasterUrl(fileHash: string): string | null {
    if (!isFileHash(fileHash)) return null;

    if (!(getStorage() instanceof LocalStorageProvider)) return null;

    return toHlsUrl(fileHash, 'master.m3u8', env.FILE_URL_EXPIRES_SECONDS);
}
