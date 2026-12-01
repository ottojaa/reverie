import { sql, type Kysely } from 'kysely';

/**
 * Stores when a photo's position was fixed, which can be well before the photo was taken.
 *
 * up():
 *  1. photo_metadata gains `gps_at`, the instant of the GPS fix; null when the file says none.
 *  2. Every live image with coordinates is marked unread, so the media re-read of the embed backfill reads its file once
 *     more and fills `gps_at`. Reading a file again is not a change to the document: `updated_at` stays.
 *
 * Code that predates this migration runs on it unchanged: it never names the new column.
 *
 * down(): drops the column. The cleared read marks stay cleared; reading a file again only fills empty columns.
 */

export async function up(db: Kysely<unknown>): Promise<void> {
    await sql`ALTER TABLE photo_metadata ADD COLUMN gps_at timestamptz`.execute(db);
    await sql`SELECT set_config('reverie.keep_updated_at', 'on', true)`.execute(db);
    await sql`
        UPDATE documents d SET media_read_at = NULL
        FROM photo_metadata pm
        WHERE pm.document_id = d.id
          AND pm.latitude IS NOT NULL AND pm.longitude IS NOT NULL
          AND d.mime_type LIKE 'image/%' AND d.deleted_at IS NULL
    `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
    await sql`ALTER TABLE photo_metadata DROP COLUMN gps_at`.execute(db);
}
