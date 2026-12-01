import { formatPositionAge, formatPositionNote, toPositionAgeSeconds } from '@reverie/shared';
import { db } from '../db/kysely';
import { formatClockDate, formatDateOnly } from '../utils/date';
import { isPhoto, withholdsImageContent } from './photo';

/**
 * The only code that turns a document into tool output. Rows are built from an allowlist of
 * fields, never by stripping a fuller record, so a field added to a query cannot leak by accident.
 */

export const ROW_TAG_LIMIT = 5;

/** Columns every document query selects for a row (aliases: d documents, f folders, pm photo_metadata). */
export const DOCUMENT_ROW_COLUMNS = [
    'd.id',
    'd.original_filename',
    'd.mime_type',
    'd.document_category',
    'd.extracted_date',
    'f.path as folder_path',
    'd.camera_read_at as camera_read_at',
    'pm.taken_at as taken_at',
    'pm.taken_at_offset as taken_at_offset',
    'pm.gps_at as gps_at',
    'pm.latitude as latitude',
    'pm.longitude as longitude',
    'pm.camera_make as camera_make',
    'pm.camera_model as camera_model',
    'pm.lens_model as lens_model',
    'pm.place as place',
] as const;

export interface DocumentRowSource {
    id: string;
    original_filename: string;
    mime_type: string;
    document_category: string | null;
    extracted_date: Date | null;
    folder_path: string | null;
    camera_read_at: Date | null;
    taken_at: Date | null;
    taken_at_offset: string | null;
    gps_at: Date | null;
    latitude: number | null;
    longitude: number | null;
    camera_make: string | null;
    camera_model: string | null;
    lens_model: string | null;
    place: string | null;
}

export interface DocumentRow {
    id: string;
    filename: string;
    type: string;
    date: string | null;
    folder: string | null;
    place?: string;
    /** Set when the place comes from a position fixed well before or after the photo: "4 h before". */
    position_age?: string;
    tags: string[];
}

/** One document in detail says when such a position was fixed, in full. */
export type DetailedDocumentRow = Omit<DocumentRow, 'position_age'> & { position_note?: string };

export function toPlace(source: Pick<DocumentRowSource, 'place'>): string | undefined {
    return source.place || undefined;
}

/**
 * The date a document is shown with. An image whose content is withheld gets its capture date only:
 * its `extracted_date` is the model's reading of the picture.
 */
export function toDisplayDate(source: DocumentRowSource): string | null {
    const captured = formatClockDate(source.taken_at);

    if (withholdsImageContent(source)) return captured;

    return formatDateOnly(source.extracted_date) ?? captured;
}

export function toDocumentType(source: DocumentRowSource): string {
    if (isPhoto(source)) return 'photo';

    return source.document_category ?? 'other';
}

function toPositionAge(source: DocumentRowSource): number | null {
    return toPositionAgeSeconds(source.taken_at, source.taken_at_offset, source.gps_at);
}

function toBaseRow(source: DocumentRowSource, tags: string[]): DocumentRow {
    const row: DocumentRow = {
        id: source.id,
        filename: source.original_filename,
        type: toDocumentType(source),
        date: toDisplayDate(source),
        folder: source.folder_path,
        tags: tags.slice(0, ROW_TAG_LIMIT),
    };
    const place = toPlace(source);

    return place === undefined ? row : { ...row, place };
}

export function toDocumentRow(source: DocumentRowSource, tags: string[]): DocumentRow {
    const row = toBaseRow(source, tags);
    const age = formatPositionAge(toPositionAge(source));

    return row.place && age ? { ...row, position_age: age } : row;
}

export function toDetailedDocumentRow(source: DocumentRowSource, tags: string[]): DetailedDocumentRow {
    const row = toBaseRow(source, tags);
    const note = formatPositionNote(source.taken_at?.toISOString(), toPositionAge(source));

    return row.place && note ? { ...row, position_note: note } : row;
}

/** Tags per document id (alphabetical, so the few a row shows are stable). */
export async function loadTags(ids: string[]): Promise<Map<string, string[]>> {
    const byId = new Map<string, string[]>();

    if (ids.length === 0) return byId;

    const rows = await db.selectFrom('document_tags').select(['document_id', 'tag']).where('document_id', 'in', ids).orderBy('tag').execute();

    for (const row of rows) byId.set(row.document_id, [...(byId.get(row.document_id) ?? []), row.tag]);

    return byId;
}
