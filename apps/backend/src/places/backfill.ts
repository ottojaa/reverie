import { sql, type Kysely } from 'kysely';
import type { Database } from '../db/schema';
import { rebuildSearchVectors } from '../tools/write';
import { loadPlaceDataset } from './dataset';
import { lookupPlace } from './lookup-place';

const PAGE_SIZE = 500;

interface Row {
    document_id: string;
    latitude: number;
    longitude: number;
}

/** The next rows with coordinates that a dataset other than `version`, or none, named. */
async function fetchStaleRows(db: Kysely<Database>, version: string, after: string | null): Promise<Row[]> {
    const rows = await db
        .selectFrom('photo_metadata')
        .select(['document_id', 'latitude', 'longitude'])
        .where('latitude', 'is not', null)
        .where('longitude', 'is not', null)
        .where(sql<boolean>`place_version IS DISTINCT FROM ${version}`)
        .$if(after !== null, (query) => query.where('document_id', '>', after!))
        .orderBy('document_id')
        .limit(PAGE_SIZE)
        .execute();

    return rows as Row[];
}

async function renamePlaces(db: Kysely<Database>, version: string, rows: Row[]): Promise<void> {
    const found = await Promise.all(rows.map(async (row) => ({ id: row.document_id, place: await lookupPlace(row.latitude, row.longitude) })));

    await db.transaction().execute(async (trx) => {
        // A looked-up place is not an edit: the documents keep their modification time (migration 033).
        await sql`SELECT set_config('reverie.keep_updated_at', 'on', true)`.execute(trx);

        for (const { id, place } of found) {
            await trx
                .updateTable('photo_metadata')
                .set(place)
                .where('document_id', '=', id)
                // A row written with this dataset in the meantime is newer than what was read above.
                .where(sql<boolean>`place_version IS DISTINCT FROM ${version}`)
                .execute();
        }

        await rebuildSearchVectors(
            trx,
            found.map(({ id }) => id),
        );
    });
}

/**
 * Looks up again every stored coordinate the current place dataset has not named yet, a page at a time in document order,
 * and returns how many. `after` resumes a run, and `saveCursor` is told where it has got to. Does nothing without a
 * dataset, so stored places are never emptied for lack of one.
 */
export async function backfillPlaces(db: Kysely<Database>, after: string | null, saveCursor: (after: string) => Promise<unknown>): Promise<number> {
    const dataset = loadPlaceDataset();

    if (!dataset) return 0;

    let cursor = after;
    let total = 0;

    for (;;) {
        const rows = await fetchStaleRows(db, dataset.version, cursor);

        if (rows.length === 0) return total;

        await renamePlaces(db, dataset.version, rows);
        total += rows.length;
        cursor = rows.at(-1)!.document_id;
        await saveCursor(cursor);
    }
}
