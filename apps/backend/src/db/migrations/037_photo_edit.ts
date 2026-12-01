import { sql, type Kysely } from 'kysely';

/**
 * A photo edited on the phone keeps its untouched original beside the rendition that is shown.
 *
 * up(): `documents` gains `original_file_path`, `original_file_hash`, `original_mime_type`, `original_size_bytes`,
 * `original_width`, `original_height` (the file as it was before the first edit), `edit_recipe` (the list of changes
 * the editor reopens from) and `edited_at`. All are null on every existing row, so nothing is rewritten. A CHECK
 * keeps them together: an unedited row has none of them; an edited row has the path, hash, type, size, recipe and
 * time (width and height may still be null, as they are on `documents`). Two partial indexes serve the reference
 * check for deleting a stored file (`original_file_path`) and the content check of a phone backup
 * (`original_file_hash`).
 *
 * Code that predates this migration runs on it unchanged: it never names the new columns, and no row has them set
 * until the new endpoint is used.
 *
 * down(): an edited row goes back to showing its original (the original's path, hash, type, size and dimensions
 * move back into the shown-file columns, and the thumbnails are dropped and marked failed, which is the state
 * `scripts/backfill-thumbnails.ts` makes them again from), then the indexes,
 * the CHECK and the columns go. The rendition's file stays on disk with nothing pointing at it, and the edit
 * recipe is lost.
 */

export async function up(db: Kysely<unknown>): Promise<void> {
    await sql`
        ALTER TABLE documents
            ADD COLUMN original_file_path text,
            ADD COLUMN original_file_hash text,
            ADD COLUMN original_mime_type text,
            ADD COLUMN original_size_bytes bigint,
            ADD COLUMN original_width integer,
            ADD COLUMN original_height integer,
            ADD COLUMN edit_recipe jsonb,
            ADD COLUMN edited_at timestamptz,
            ADD CONSTRAINT documents_edit_columns_together CHECK (
                (
                    original_file_path IS NULL AND original_file_hash IS NULL AND original_mime_type IS NULL
                    AND original_size_bytes IS NULL AND original_width IS NULL AND original_height IS NULL
                    AND edit_recipe IS NULL AND edited_at IS NULL
                ) OR (
                    original_file_path IS NOT NULL AND original_file_hash IS NOT NULL AND original_mime_type IS NOT NULL
                    AND original_size_bytes IS NOT NULL AND edit_recipe IS NOT NULL AND edited_at IS NOT NULL
                )
            )
    `.execute(db);
    await sql`CREATE INDEX idx_documents_original_file_path ON documents (original_file_path) WHERE original_file_path IS NOT NULL`.execute(db);
    await sql`CREATE INDEX idx_documents_original_file_hash ON documents (original_file_hash) WHERE original_file_hash IS NOT NULL`.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
    // The rendition goes; the thumbnails (of the rendition) go with it, to be made again from the original.
    // `updated_at` moves on purpose: the shown file changed, so clients that sync by it fetch the row again.
    await sql`
        UPDATE documents SET
            file_path = original_file_path,
            file_hash = original_file_hash,
            mime_type = original_mime_type,
            size_bytes = original_size_bytes,
            width = original_width,
            height = original_height,
            thumbnail_paths = NULL,
            thumbnail_status = 'failed'
        WHERE original_file_path IS NOT NULL
    `.execute(db);
    await sql`DROP INDEX idx_documents_original_file_hash`.execute(db);
    await sql`DROP INDEX idx_documents_original_file_path`.execute(db);
    await sql`
        ALTER TABLE documents
            DROP CONSTRAINT documents_edit_columns_together,
            DROP COLUMN edited_at,
            DROP COLUMN edit_recipe,
            DROP COLUMN original_height,
            DROP COLUMN original_width,
            DROP COLUMN original_size_bytes,
            DROP COLUMN original_mime_type,
            DROP COLUMN original_file_hash,
            DROP COLUMN original_file_path
    `.execute(db);
}
