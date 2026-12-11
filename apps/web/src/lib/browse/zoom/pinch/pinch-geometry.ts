import type { ThumbnailSize } from '@reverie/shared';
import { cellWidthOf, gapOf, lookOf, rowHeightOf, thumbnailFor, ZOOM_COLUMNS, type CardLook } from '../zoom-steps';
import type { LayerShape } from './pinch-math';

/** The card's border and, under the picture, the room the name and the size/date line take (padding included), in px. */
const CARD_BORDER = 1;
const DETAILS_NAME_ROOM = 32; // p-3 top and a 20 px name line
const DETAILS_META_ROOM = 20; // mt-1 and a 16 px size/date line
const NAME_NAME_ROOM = 22; // py-1.5 top and a 16 px name line

/** One zoom stop's Cards layout in a grid of a given width: what the real grid draws there, by the same rules. */
export interface StopLayout extends LayerShape {
    columns: number;
    look: CardLook;
    gap: number;
    /** A card's width. */
    width: number;
    /** Column pitch: a card's width and a gap. */
    pitch: number;
    /** The picture size the real grid asks for at this stop. */
    thumbnail: ThumbnailSize;
}

/** Stop `columns` laid out in a grid `gridWidth` wide (the virtualiser's rows: height from rowHeightOf, then the gap). */
export function toStopLayout(gridWidth: number, columns: number, pixelRatio: number): StopLayout {
    const look = lookOf(columns);
    const gap = gapOf(columns);
    const width = cellWidthOf(gridWidth, columns);
    const height = rowHeightOf(gridWidth, columns);
    const picture = look === 'picture' ? height : CARD_BORDER + (width - 2 * CARD_BORDER) * 0.75;

    return {
        columns,
        look,
        gap,
        width,
        pitch: width + gap,
        height,
        rowPitch: height + gap,
        picture,
        nameRoom: look === 'details' ? DETAILS_NAME_ROOM : look === 'name' ? NAME_NAME_ROOM : 0,
        metaRoom: look === 'details' ? DETAILS_META_ROOM : 0,
        thumbnail: thumbnailFor(width, pixelRatio),
    };
}

/** Every stop's layout, in `ZOOM_COLUMNS` order. */
export function toStopLayouts(gridWidth: number, pixelRatio: number): StopLayout[] {
    return ZOOM_COLUMNS.map((columns) => toStopLayout(gridWidth, columns, pixelRatio));
}

/** Each stop's size against stop `at`'s, as a natural log of their column pitches: the zoom at which each is at rest. */
export function toLevels(layouts: readonly StopLayout[], at: number): number[] {
    const base = layouts[at]?.pitch ?? 1;

    return layouts.map((layout) => Math.log(layout.pitch / base));
}

/** The height of a stop's text lines under the picture (and the bottom border), which keep their size while the picture zooms. */
export function textHeightOf(layout: StopLayout): number {
    return layout.height - layout.picture;
}
