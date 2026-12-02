import type { Document } from '@reverie/shared';
import type { JustifiedRow } from './justified-rows';

/** A row of pictures. `widths` and `height` are set when the layout fixes them (Justified); otherwise the row is `columns` equal cells. */
export interface CardsRow {
    key: string;
    documents: Document[];
    widths?: number[];
    height?: number;
}

interface GridRowOptions {
    columns: number;
    /** Splits the documents into rows with fixed widths and height (Justified); `columns` equal cells when omitted. */
    pack?: ((documents: Document[]) => JustifiedRow[]) | undefined;
}

/**
 * Lays `documents` (already in the list's order) out as rows of `columns` cards, or as the rows `pack` returns.
 * A row is keyed by its first document so it keeps its identity while later pages load.
 */
export function buildGridRows(documents: Document[], { columns, pack }: GridRowOptions): CardsRow[] {
    if (pack) {
        return pack(documents).map((row) => ({
            key: `cards:${row.documents[0]?.id}`,
            documents: row.documents,
            widths: row.widths,
            height: row.height,
        }));
    }

    const rows: CardsRow[] = [];

    for (let start = 0; start < documents.length; start += columns) {
        const slice = documents.slice(start, start + columns);

        rows.push({ key: `cards:${slice[0]?.id}`, documents: slice });
    }

    return rows;
}
