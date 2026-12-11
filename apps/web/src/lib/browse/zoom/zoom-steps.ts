import { THUMBNAIL_SIZES, type ThumbnailSize } from '@reverie/shared';

/** Cards per row at each zoom level, furthest out (most columns) first: the slider's nine stops. */
export const ZOOM_COLUMNS: readonly number[] = [16, 12, 10, 8, 6, 5, 4, 3, 2];

/** The fewest columns a zoom has; a count below it (one column, from before it went) opens at it. */
export const FEWEST_ZOOM_COLUMNS = 2;

export type CardLook = 'details' | 'name' | 'picture';

/** Space between cards at the three looks, in px. */
export const GAP_BY_LOOK: Record<CardLook, number> = { details: 16, name: 10, picture: 4 };

/** The card's border, the footer's height with a name, size and date and with a name only, in px. */
const CARD_BORDER = 1;
const DETAILS_FOOTER = 64; // p-3 around a 20px name line, mt-1 and a 16px size/date line
const NAME_FOOTER = 28;

/** Justified rows are about `width / (columns * HEIGHT_DIVISOR)` tall: five rows' worth of pictures per screen width at 5. */
const HEIGHT_DIVISOR = 1.05;

const THUMBNAIL_ORDER: readonly ThumbnailSize[] = ['sm', 'md', 'lg'];

export function isZoomColumns(value: unknown): value is number {
    return typeof value === 'number' && ZOOM_COLUMNS.includes(value);
}

/** Where the slider sits for `columns`: 0 is furthest out. A count that is no step sits at the nearest one. */
export function levelOf(columns: number): number {
    let best = 0;

    for (let level = 1; level < ZOOM_COLUMNS.length; level++) {
        const current = ZOOM_COLUMNS[level] ?? columns;
        const nearest = ZOOM_COLUMNS[best] ?? columns;

        if (Math.abs(current - columns) < Math.abs(nearest - columns)) best = level;
    }

    return best;
}

/** The column count at a slider level, clamped to the ends. */
export function columnsAt(level: number): number {
    const clamped = Math.min(ZOOM_COLUMNS.length - 1, Math.max(0, Math.round(level)));

    return ZOOM_COLUMNS[clamped] ?? 5;
}

export function lookOf(columns: number): CardLook {
    if (columns <= 6) return 'details';

    if (columns <= 10) return 'name';

    return 'picture';
}

export function gapOf(columns: number): number {
    return GAP_BY_LOOK[lookOf(columns)];
}

/** Width of one card when `columns` of them share a grid `gridWidth` wide. */
export function cellWidthOf(gridWidth: number, columns: number): number {
    return (gridWidth - gapOf(columns) * (columns - 1)) / columns;
}

/** A cards row's height including its border: the picture (4:3) and the look's footer, or the square tile. */
export function rowHeightOf(gridWidth: number, columns: number): number {
    const look = lookOf(columns);
    const cell = cellWidthOf(gridWidth, columns);

    if (look === 'picture') return cell;

    const footer = look === 'name' ? NAME_FOOTER : DETAILS_FOOTER;

    return (cell - 2 * CARD_BORDER) * 0.75 + footer + 2 * CARD_BORDER;
}

/** The height Justified rows aim for at `columns`: taller the fewer columns, from the drawing's rule. */
export function justifiedHeightOf(gridWidth: number, columns: number): number {
    return gridWidth / (columns * HEIGHT_DIVISOR);
}

/** The smallest picture size that is at least `cellWidth * pixelRatio` px wide, the largest when none is. */
export function thumbnailFor(cellWidth: number, pixelRatio: number): ThumbnailSize {
    const wanted = cellWidth * pixelRatio;

    return THUMBNAIL_ORDER.find((size) => THUMBNAIL_SIZES[size] >= wanted) ?? 'lg';
}

/** One step in (fewer columns, bigger cards) or out from `columns`; stays put at the ends. */
export function stepFrom(columns: number, direction: 'in' | 'out'): number {
    return columnsAt(levelOf(columns) + (direction === 'in' ? 1 : -1));
}
