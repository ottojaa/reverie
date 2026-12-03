import type { Virtualizer } from '@tanstack/react-virtual';
import type { CardsRow } from '../grid-rows';
import type { NavItem, NavLayout, NavRow } from './geometry.js';

// The bottom selection bar covers this much of the scroller's lower edge; a row the keyboard scrolls to stops above it.
export const NAV_SCROLL_PADDING_END = 96;
// The ring is drawn outside its item, so a row the keyboard scrolls to stops this far below the scroller's top edge, not flush with it.
export const NAV_SCROLL_PADDING_START = 12;

/** Scrolls a virtualized list so row `rowIndex` is in view. The first row scrolls to the very top, so the page header above the list shows too. */
export function revealRow(virtualizer: Pick<Virtualizer<HTMLElement, Element>, 'scrollToIndex' | 'scrollToOffset'>, rowIndex: number) {
    if (rowIndex === 0) {
        virtualizer.scrollToOffset(0);

        return;
    }

    virtualizer.scrollToIndex(rowIndex, { align: 'auto' });
}

/** Where a virtualized row sits, as the virtualizer measured it (`start` includes the list's `scrollMargin`). */
export interface MeasuredRow {
    start: number;
    size: number;
}

interface GridNavOptions {
    rows: CardsRow[];
    measurements: ReadonlyArray<MeasuredRow | undefined>;
    scrollMargin: number;
    /** The width the rows are laid out in. */
    width: number;
    columns: number;
    gap: number;
    /** Cards are `columns` equal cells; the tile layouts carry their own widths (or square tiles of `tileSide`). */
    isCards: boolean;
    tileSide: number;
}

/** The picture grids' rows and cells, in the grid element's own coordinates. */
export function gridNavLayout({ rows, measurements, scrollMargin, width, columns, gap, isCards, tileSide }: GridNavOptions): NavLayout {
    const cell = (width - (columns - 1) * gap) / columns;
    const navRows: NavRow[] = [];

    rows.forEach((row, index) => {
        const measured = measurements[index];

        if (!measured) return;

        let left = 0;
        const items = row.documents.map<NavItem>((doc, i) => {
            const itemWidth = isCards ? cell : (row.widths?.[i] ?? tileSide);
            const item = { key: doc.id, ids: [doc.id], left, width: itemWidth };
            left += itemWidth + gap;

            return item;
        });
        navRows.push({ top: measured.start - scrollMargin, height: measured.size, items });
    });

    return { rows: navRows, order: rows.flatMap((row) => row.documents.map((doc) => doc.id)) };
}

/** One entry of a table: what the keyboard calls it, and the documents it stands for (a folded group stands for all its members). */
export interface TableEntry {
    key: string;
    ids: string[];
}

/** A table is one full-width item per row; `order` is the list a Shift range runs through, which may differ from the rows' (a group's members are also rows once it is open). */
export function tableNavLayout(
    entries: TableEntry[],
    measurements: ReadonlyArray<MeasuredRow | undefined>,
    scrollMargin: number,
    width: number,
    order: string[],
): NavLayout {
    const rows: NavRow[] = [];

    entries.forEach((entry, index) => {
        const measured = measurements[index];

        if (measured) rows.push({ top: measured.start - scrollMargin, height: measured.size, items: [{ key: entry.key, ids: entry.ids, left: 0, width }] });
    });

    return { rows, order };
}
