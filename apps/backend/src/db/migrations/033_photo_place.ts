import { sql, type Kysely } from 'kysely';
import type { Database } from '../schema';
import * as searchVectorBefore from './005_update_search_vector';

/**
 * Names a photo's place as municipality plus an optional district.
 *
 * up():
 *  1. photo_metadata gains `district`, `place_version` (the place dataset that named the row; null until one has) and
 *     `place`, generated from district, city and country: "Oulunkylä, Helsinki", else "Helsinki, Finland".
 *  2. rebuild_document_search_vector indexes the district too.
 *  3. The documents.updated_at trigger stays quiet while `reverie.keep_updated_at` is 'on', which only the place
 *     backfill sets: looking a place up again is not a change to the document.
 *
 * Code that predates this migration runs on it unchanged: it never writes the new columns.
 *
 * down(): drops the columns, restores the search function of migration 005 and the unconditional trigger.
 */

export async function up(db: Kysely<unknown>): Promise<void> {
    await sql`ALTER TABLE photo_metadata ADD COLUMN district text, ADD COLUMN place_version text`.execute(db);
    await sql`
        ALTER TABLE photo_metadata ADD COLUMN place text GENERATED ALWAYS AS (
            CASE
                WHEN district IS NOT NULL AND city IS NOT NULL THEN district || ', ' || city
                WHEN city IS NOT NULL AND country IS NOT NULL THEN city || ', ' || country
                ELSE COALESCE(district, city, country)
            END
        ) STORED
    `.execute(db);
    await defineSearchVector(db);
    await replaceUpdatedAtTrigger(db, sql`WHEN (current_setting('reverie.keep_updated_at', true) IS DISTINCT FROM 'on')`);
}

export async function down(db: Kysely<unknown>): Promise<void> {
    await sql`SELECT set_config('reverie.keep_updated_at', 'on', true)`.execute(db);
    // Restores the function and rebuilds every search vector with it.
    await searchVectorBefore.up(db as Kysely<Database>);
    await sql`ALTER TABLE photo_metadata DROP COLUMN place, DROP COLUMN district, DROP COLUMN place_version`.execute(db);
    await replaceUpdatedAtTrigger(db, sql``);
}

/** Migration 005's function with the district added to the place words. */
async function defineSearchVector(db: Kysely<unknown>): Promise<void> {
    await sql`
    CREATE OR REPLACE FUNCTION rebuild_document_search_vector(doc_id uuid)
    RETURNS void AS $$
    DECLARE
        v_filename       text;
        v_category       text;
        v_mime_type      text;
        v_ocr_text       text;
        v_llm_title      text;
        v_llm_summary    text;
        v_district       text;
        v_city           text;
        v_country        text;
        v_taken_at       timestamptz;
        v_extracted_date date;
        v_tags_text      text;
        v_date_tokens    text := '';
        v_mime_tokens    text := '';
        v_file_ext       text := '';
        v_vec            tsvector;
    BEGIN
        SELECT d.original_filename, d.document_category, d.extracted_date, d.mime_type
          INTO v_filename, v_category, v_extracted_date, v_mime_type
          FROM documents d WHERE d.id = doc_id;

        IF NOT FOUND THEN RETURN; END IF;

        SELECT ocr.raw_text INTO v_ocr_text
          FROM ocr_results ocr WHERE ocr.document_id = doc_id;

        SELECT llm.metadata->>'title', llm.summary
          INTO v_llm_title, v_llm_summary
          FROM llm_results llm WHERE llm.document_id = doc_id;

        SELECT pm.district, pm.city, pm.country, pm.taken_at
          INTO v_district, v_city, v_country, v_taken_at
          FROM photo_metadata pm WHERE pm.document_id = doc_id;

        SELECT string_agg(dt.tag, ' ')
          INTO v_tags_text
          FROM document_tags dt WHERE dt.document_id = doc_id;

        IF v_taken_at IS NOT NULL THEN
            v_date_tokens := to_char(v_taken_at, 'YYYY')
                || ' ' || to_char(v_taken_at, 'FMMonth')
                || ' ' || to_char(v_taken_at, 'FMMonth YYYY');
        ELSIF v_extracted_date IS NOT NULL THEN
            v_date_tokens := to_char(v_extracted_date, 'YYYY')
                || ' ' || to_char(v_extracted_date, 'FMMonth')
                || ' ' || to_char(v_extracted_date, 'FMMonth YYYY');
        END IF;

        -- Derive searchable tokens from mime type (e.g. 'video/mp4' -> 'video mp4')
        IF v_mime_type IS NOT NULL THEN
            v_mime_tokens := replace(v_mime_type, '/', ' ');
            -- Also strip 'application' and 'image' prefixes so 'pdf' alone matches
            v_mime_tokens := regexp_replace(v_mime_tokens, '\bapplication\b', '', 'g');
            v_mime_tokens := regexp_replace(v_mime_tokens, '\bimage\b', '', 'g');
            v_mime_tokens := trim(v_mime_tokens);
        END IF;

        -- Extract file extension from filename (e.g. 'report.pdf' -> 'pdf')
        IF v_filename IS NOT NULL AND position('.' IN v_filename) > 0 THEN
            v_file_ext := lower(reverse(split_part(reverse(v_filename), '.', 1)));
        END IF;

        v_vec :=
            setweight(to_tsvector('english', COALESCE(v_llm_title, '')), 'A')
            || setweight(to_tsvector('simple',
                COALESCE(v_tags_text, '')
                || ' ' || COALESCE(v_category, '')
                || ' ' || COALESCE(v_filename, '')
                || ' ' || COALESCE(v_mime_tokens, '')
                || ' ' || COALESCE(v_file_ext, '')
            ), 'B')
            || setweight(to_tsvector('english',
                COALESCE(v_district, '')
                || ' ' || COALESCE(v_city, '')
                || ' ' || COALESCE(v_country, '')
                || ' ' || v_date_tokens
            ), 'C')
            || setweight(to_tsvector('english',
                COALESCE(v_ocr_text, '')
                || ' ' || COALESCE(v_llm_summary, '')
            ), 'D');

        UPDATE documents SET search_vector = v_vec WHERE id = doc_id;
    END;
    $$ LANGUAGE plpgsql;
    `.execute(db);
}

async function replaceUpdatedAtTrigger(db: Kysely<unknown>, condition: ReturnType<typeof sql>): Promise<void> {
    await sql`DROP TRIGGER documents_updated_at ON documents`.execute(db);
    await sql`
        CREATE TRIGGER documents_updated_at BEFORE UPDATE ON documents
        FOR EACH ROW ${condition} EXECUTE FUNCTION update_updated_at()
    `.execute(db);
}
