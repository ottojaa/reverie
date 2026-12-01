import { sql, type Kysely } from 'kysely';

/**
 * A video whose file records only the UTC creation time was stored with the offset '+00:00', which says its local clock
 * was on UTC. Such a time is now stored with '-00:00' (the local zone is unknown), and only the file can say which of
 * the two a stored '+00:00' was.
 *
 * up(): every live video with the offset '+00:00' is marked unread and loses the offset, so the media re-read of the
 * embed backfill probes its file once more and fills in '-00:00' or '+00:00'. `taken_at` is right for both already.
 * Reading a file again is not a change to the document: `updated_at` stays.
 *
 * Until that re-read, which can be hours after the deploy, these videos show the UTC clock with no offset on the web.
 * That is expected. Where the file no longer carries a date (or cannot be read), the re-read writes '-00:00'.
 *
 * Code that predates this migration runs on it unchanged.
 *
 * down(): '-00:00' goes back to '+00:00'. The cleared read marks stay cleared.
 */

export async function up(db: Kysely<unknown>): Promise<void> {
    await sql`SELECT set_config('reverie.keep_updated_at', 'on', true)`.execute(db);
    // The read marks first: they are found by the offset the second statement clears.
    await sql`
        UPDATE documents d SET media_read_at = NULL
        FROM photo_metadata pm
        WHERE pm.document_id = d.id
          AND pm.taken_at_offset = '+00:00'
          AND d.mime_type LIKE 'video/%' AND d.deleted_at IS NULL
    `.execute(db);
    await sql`
        UPDATE photo_metadata pm SET taken_at_offset = NULL
        FROM documents d
        WHERE d.id = pm.document_id
          AND pm.taken_at_offset = '+00:00'
          AND d.mime_type LIKE 'video/%' AND d.deleted_at IS NULL
    `.execute(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
    await sql`UPDATE photo_metadata SET taken_at_offset = '+00:00' WHERE taken_at_offset = '-00:00'`.execute(db);
}
