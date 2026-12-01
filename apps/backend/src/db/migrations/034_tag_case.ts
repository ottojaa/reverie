import { sql, type Kysely } from 'kysely';

/**
 * Tags that differ only in case become one tag, under one spelling per user.
 *
 * up():
 *  1. Per user, each tag held in several spellings keeps the one on the most documents; on a tie the one with
 *     capitals, then the earliest.
 *  2. A document holding two of the spellings keeps one row: its `user` tag, else its `taught` one (a label reconcile
 *     manages it), else its `auto` one (an LLM reprocess replaces it).
 *  3. The other rows and the taught labels' names are respelled, and the search text of every changed document is
 *     rebuilt without moving its `updated_at`.
 *  4. Unique indexes keep a document from holding a tag twice, and a user from having two labels for it.
 *
 * Code that predates this migration runs on it, but adding a tag a document already has in another case fails there.
 * A second run changes nothing.
 *
 * down(): drops the indexes. The merged spellings and the removed duplicate rows are not restored.
 */

export async function up(db: Kysely<unknown>): Promise<void> {
    // The server is running meanwhile: its writes wait, so none can add a second spelling before the indexes exist.
    await sql`LOCK TABLE document_tags, taught_labels IN SHARE ROW EXCLUSIVE MODE`.execute(db);
    await pickSpellings(db);
    const removed = await removeDuplicates(db);
    const respelled = await respellTags(db);

    await respellLabels(db);
    await rebuildSearchText(db, [...new Set([...removed, ...respelled])]);
    await sql`DROP TABLE tag_spellings`.execute(db);
    await createIndexes(db);
}

export async function down(db: Kysely<unknown>): Promise<void> {
    await sql`DROP INDEX IF EXISTS document_tags_document_id_lower_tag_unique`.execute(db);
    await sql`DROP INDEX IF EXISTS idx_document_tags_lower_tag`.execute(db);
    await sql`DROP INDEX IF EXISTS taught_labels_user_id_lower_name_unique`.execute(db);
}

/** The spelling each user keeps for each tag. */
async function pickSpellings(db: Kysely<unknown>): Promise<void> {
    await sql`
        CREATE TEMPORARY TABLE tag_spellings AS
        SELECT DISTINCT ON (user_id, lower(tag)) user_id, tag
        FROM (
            SELECT d.user_id, dt.tag, count(*) AS documents, min(dt.created_at) AS first_used
            FROM document_tags dt JOIN documents d ON d.id = dt.document_id
            GROUP BY d.user_id, dt.tag
        ) used
        ORDER BY user_id, lower(tag), documents DESC, (tag <> lower(tag)) DESC, first_used, tag
    `.execute(db);
}

async function removeDuplicates(db: Kysely<unknown>): Promise<string[]> {
    const { rows } = await sql<{ document_id: string }>`
        DELETE FROM document_tags WHERE id IN (
            SELECT id FROM (
                SELECT id, row_number() OVER (
                    PARTITION BY document_id, lower(tag)
                    ORDER BY array_position(ARRAY['user', 'taught', 'auto'], source::text), created_at, id
                ) AS place
                FROM document_tags
            ) ranked
            WHERE place > 1
        )
        RETURNING document_id
    `.execute(db);

    return rows.map((row) => row.document_id);
}

async function respellTags(db: Kysely<unknown>): Promise<string[]> {
    const { rows } = await sql<{ document_id: string }>`
        UPDATE document_tags dt SET tag = s.tag
        FROM documents d, tag_spellings s
        WHERE d.id = dt.document_id AND s.user_id = d.user_id AND lower(s.tag) = lower(dt.tag) AND s.tag <> dt.tag
        RETURNING dt.document_id
    `.execute(db);

    return rows.map((row) => row.document_id);
}

async function respellLabels(db: Kysely<unknown>): Promise<void> {
    await sql`
        UPDATE taught_labels l SET name = s.tag
        FROM tag_spellings s
        WHERE s.user_id = l.user_id AND lower(s.tag) = lower(l.name) AND s.tag <> l.name
    `.execute(db);
}

async function rebuildSearchText(db: Kysely<unknown>, documentIds: string[]): Promise<void> {
    // Respelling a tag is not a change to the document (see migration 033).
    await sql`SELECT set_config('reverie.keep_updated_at', 'on', true)`.execute(db);
    await sql`SELECT rebuild_document_search_vector(id) FROM unnest(${documentIds}::uuid[]) AS id`.execute(db);
}

async function createIndexes(db: Kysely<unknown>): Promise<void> {
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS document_tags_document_id_lower_tag_unique ON document_tags (document_id, lower(tag))`.execute(db);
    await sql`CREATE INDEX IF NOT EXISTS idx_document_tags_lower_tag ON document_tags (lower(tag))`.execute(db);
    await sql`CREATE UNIQUE INDEX IF NOT EXISTS taught_labels_user_id_lower_name_unique ON taught_labels (user_id, lower(name))`.execute(db);
}
