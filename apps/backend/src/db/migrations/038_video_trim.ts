import { sql, type Kysely } from 'kysely';

/**
 * A trimmed video keeps its whole original beside the cut that is shown (the columns of migration 037), and now also
 * remembers how long the original is.
 *
 * up(): `documents` gains `original_duration_seconds`, the length of the file in `original_file_path`, null on every
 * existing row. It is deliberately outside 037's CHECK, so a photo (which has no duration) is a valid edited row
 * without it. Nothing is rewritten, and code that predates this migration never names the column.
 *
 * down(): a trimmed video (its `edit_recipe` carries a `kind`; a photo recipe never does) goes back to showing its
 * whole original, as 037's down does for every edit: the original's path, hash, type, size and duration move back into
 * the shown-file columns, the thumbnails are dropped and marked failed, the HLS ladder is marked pending, and the
 * edit columns are emptied so the row is unedited again. Code from before this migration reads `edit_recipe` as a
 * photo recipe, so a video recipe must not outlive it. The cut's file stays on disk with nothing pointing at it.
 * Then the column goes.
 */

export async function up(db: Kysely<unknown>): Promise<void> {
    await sql`ALTER TABLE documents ADD COLUMN original_duration_seconds double precision`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
    // `updated_at` moves on purpose: the shown file changed, so clients that sync by it fetch the row again.
    await sql`
        UPDATE documents SET
            file_path = original_file_path,
            file_hash = original_file_hash,
            mime_type = original_mime_type,
            size_bytes = original_size_bytes,
            width = original_width,
            height = original_height,
            duration_seconds = original_duration_seconds,
            thumbnail_paths = NULL,
            thumbnail_status = 'failed',
            transcode_status = 'pending',
            original_file_path = NULL,
            original_file_hash = NULL,
            original_mime_type = NULL,
            original_size_bytes = NULL,
            original_width = NULL,
            original_height = NULL,
            edit_recipe = NULL,
            edited_at = NULL,
            updated_at = now()
        WHERE edit_recipe ? 'kind'
    `.execute(db);
    await sql`ALTER TABLE documents DROP COLUMN original_duration_seconds`.execute(db);
}
