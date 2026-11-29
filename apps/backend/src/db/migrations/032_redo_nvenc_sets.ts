import { Kysely, sql } from 'kysely';

/**
 * Makes every set of renditions encoded with NVENC again. The ffmpeg that made them gave h264_nvenc output a picture that
 * starts about 100 s after the sound, and no player can play that.
 *
 * up():
 *  1. Documents showing such a set (`complete`) go back to `pending`: clients play the original meanwhile, and the
 *     transcode backfill queues them behind other work.
 *  2. The set's encoder becomes `nvenc-stale`, which the transcode does not reuse. The row and its file list stay.
 *
 * No schema change, so code that predates this migration runs on it unchanged; it just does not know a stale set from a
 * good one, and would reuse it. CPU-made sets are untouched.
 *
 * down(): sets not made again yet become `nvenc`, and their pending documents `complete`, showing the old renditions.
 * Sets made again since up() are kept.
 */

export async function up(db: Kysely<unknown>): Promise<void> {
    await sql`
        UPDATE documents SET transcode_status = 'pending'
        WHERE transcode_status = 'complete' AND file_hash IN (SELECT file_hash FROM transcode_sets WHERE encoder = 'nvenc')
    `.execute(db);
    await sql`UPDATE transcode_sets SET encoder = 'nvenc-stale' WHERE encoder = 'nvenc'`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
    await sql`
        UPDATE documents SET transcode_status = 'complete'
        WHERE transcode_status = 'pending' AND file_hash IN (SELECT file_hash FROM transcode_sets WHERE encoder = 'nvenc-stale')
    `.execute(db);
    await sql`UPDATE transcode_sets SET encoder = 'nvenc' WHERE encoder = 'nvenc-stale'`.execute(db);
}
