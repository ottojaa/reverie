import bcrypt from 'bcrypt';
import { sql, type Kysely } from 'kysely';
import { afterAll, beforeAll } from 'vitest';
import type { Database, JobStatus, ThumbnailPaths } from '../db/schema';
import type { LlmMetadata } from '../llm/types';

/** Row builders for the integration tests. Each returns the new id. */

/** The cost bcrypt allows at the lowest: a hash takes about a millisecond instead of a quarter of a second. */
const CHEAP_BCRYPT_ROUNDS = 4;

/**
 * Password hashes at the lowest bcrypt cost, for the file that calls it (inside its `describe`, before any hook that
 * hashes). The product hashes at cost 12, which is a quarter of a second each on a quiet machine and several seconds
 * on a busy one; a test that signs in or saves a lock secret does it many times and only checks that the right
 * password opens and a wrong one does not, which holds at any cost. A hash made at the product's cost still verifies.
 */
export function useCheapPasswordHashes(): void {
    const productHash = bcrypt.hash;

    beforeAll(() => {
        const cheapHash = (data: string | Buffer, _rounds: unknown, ...rest: unknown[]) =>
            (productHash as (...args: unknown[]) => unknown).call(bcrypt, data, CHEAP_BCRYPT_ROUNDS, ...rest);

        Object.assign(bcrypt, { hash: cheapHash });
    });
    afterAll(() => {
        Object.assign(bcrypt, { hash: productHash });
    });
}

export interface SeedDocument {
    userId: string;
    name: string;
    folderId?: string | null;
    mime?: string;
    /** The stored size; 100 when not given. */
    sizeBytes?: number;
    category?: string | null;
    extractedDate?: Date | null;
    deleted?: boolean;
    /** The upload time; the database's now() when not given. */
    createdAt?: Date;
    /** The stored thumbnail blurhash (a rendered thumbnail); null when not given. */
    blurhash?: string | null;
    /** The stored thumbnail files (a rendered thumbnail); null when not given. */
    thumbnailPaths?: ThumbnailPaths | null;
    /** SHA-256 stored as file_hash; random when not given. */
    hash?: string;
    /** Text recognition, thumbnail and AI summary states; 'complete' for each when not given. */
    statuses?: { ocr?: JobStatus; thumbnail?: JobStatus; llm?: JobStatus };
    /** The HLS ladder's state; the column's own default ('skipped') when not given. */
    transcodeStatus?: JobStatus;
    ocrText?: string;
    summary?: string;
    entities?: string[];
    tags?: string[];
    /** When the camera EXIF was read from the file (the documents.camera_read_at marker); null (not read yet) by default. */
    cameraReadAt?: Date | null;
    /** When the full EXIF or video facts were read from the file (the documents.media_read_at marker); null (not read yet) by default. */
    mediaReadAt?: Date | null;
    photo?: {
        takenAtOffset?: string | null;
        gpsAt?: Date | null;
        iso?: number | null;
        takenAt?: Date | null;
        latitude?: number | null;
        longitude?: number | null;
        district?: string | null;
        city?: string | null;
        country?: string | null;
        cameraMake?: string | null;
        cameraModel?: string | null;
        lensModel?: string | null;
    };
}

export async function seedUser(db: Kysely<Database>, label: string): Promise<string> {
    const row = await db
        .insertInto('users')
        .values({
            email: label + '@example.test',
            display_name: label,
            password_hash: 'x',
            google_id: null,
            storage_quota_bytes: 1_000_000,
            storage_path: '/' + label,
            last_login_at: null,
        })
        .returning('id')
        .executeTakeFirstOrThrow();

    return row.id;
}

export async function seedFolder(
    db: Kysely<Database>,
    userId: string,
    name: string,
    opts: { parent?: { id: string; path: string }; isPrivate?: boolean; deleted?: boolean; createdAt?: Date } = {},
): Promise<{ id: string; path: string }> {
    const path = (opts.parent?.path ?? '') + '/' + name;
    const row = await db
        .insertInto('folders')
        .values({
            user_id: userId,
            name,
            path,
            parent_id: opts.parent?.id ?? null,
            description: null,
            emoji: null,
            sort_order: 0,
            is_private: opts.isPrivate ?? false,
            deleted_at: opts.deleted ? new Date() : null,
            created_at: opts.createdAt,
        })
        .returning('id')
        .executeTakeFirstOrThrow();

    return { id: row.id, path };
}

export async function seedDocument(db: Kysely<Database>, doc: SeedDocument): Promise<string> {
    const row = await db
        .insertInto('documents')
        .values({
            user_id: doc.userId,
            folder_id: doc.folderId ?? null,
            file_path: '/files/' + doc.name,
            file_hash: doc.hash ?? crypto.randomUUID(),
            original_filename: doc.name,
            mime_type: doc.mime ?? 'application/pdf',
            size_bytes: doc.sizeBytes ?? 100,
            width: null,
            height: null,
            duration_seconds: null,
            thumbnail_blurhash: doc.blurhash ?? null,
            thumbnail_paths: doc.thumbnailPaths ?? null,
            document_category: doc.category ?? null,
            extracted_date: doc.extractedDate ?? null,
            ocr_status: doc.statuses?.ocr ?? 'complete',
            thumbnail_status: doc.statuses?.thumbnail ?? 'complete',
            llm_status: doc.statuses?.llm ?? 'complete',
            has_meaningful_text: doc.ocrText !== undefined,
            search_vector: null,
            deleted_at: doc.deleted ? new Date() : null,
            ...(doc.createdAt && { created_at: doc.createdAt }),
            ...(doc.transcodeStatus !== undefined && { transcode_status: doc.transcodeStatus }),
            ...(doc.cameraReadAt !== undefined && { camera_read_at: doc.cameraReadAt }),
            ...(doc.mediaReadAt !== undefined && { media_read_at: doc.mediaReadAt }),
        })
        .returning('id')
        .executeTakeFirstOrThrow();
    const id = row.id;

    if (doc.ocrText !== undefined) {
        await db
            .insertInto('ocr_results')
            .values({ document_id: id, raw_text: doc.ocrText, confidence_score: 0.9, text_density: null, metadata: null, text_vector: null, duration_ms: null })
            .execute();
    }

    if (doc.summary !== undefined) {
        const metadata: LlmMetadata = {
            type: 'text_summary',
            entities: (doc.entities ?? []).map((name) => ({ type: 'other', canonical_name: name, raw_text: name })),
            topics: [],
        };

        await db
            .insertInto('llm_results')
            .values({ document_id: id, summary: doc.summary, metadata, token_count: null, processing_type: null, duration_ms: null })
            .execute();
    }

    if (doc.photo) {
        await db
            .insertInto('photo_metadata')
            .values({
                document_id: id,
                latitude: doc.photo.latitude ?? null,
                longitude: doc.photo.longitude ?? null,
                country: doc.photo.country ?? null,
                city: doc.photo.city ?? null,
                district: doc.photo.district ?? null,
                taken_at: doc.photo.takenAt ?? null,
                taken_at_offset: doc.photo.takenAtOffset ?? null,
                gps_at: doc.photo.gpsAt ?? null,
                iso: doc.photo.iso ?? null,
                camera_make: doc.photo.cameraMake ?? null,
                camera_model: doc.photo.cameraModel ?? null,
                lens_model: doc.photo.lensModel ?? null,
            })
            .execute();
    }

    for (const tag of doc.tags ?? []) await db.insertInto('document_tags').values({ document_id: id, tag, source: 'user' }).execute();

    await sql`SELECT rebuild_document_search_vector(${id}::uuid)`.execute(db);

    return id;
}
