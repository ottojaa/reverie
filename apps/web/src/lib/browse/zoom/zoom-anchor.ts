import { SWITCH_ID_ATTRIBUTE } from '../grid-switch';

/**
 * The point a zoom step holds still: the document `id`, how far down its box the point was (`fraction`, 0 to 1) and how
 * far below the scroller's top edge it was on screen (`screenY`).
 */
export interface ZoomAnchor {
    id: string;
    fraction: number;
    screenY: number;
}

const CELL_SELECTOR = `[${SWITCH_ID_ATTRIBUTE}]`;

// One record, from the step that made it to the grid that lands it: not state, nothing renders from it.
let pending: ZoomAnchor | null = null;
// A pinch's landing instead: the exact scroll its drawn layout was at, and that the step plays no dip of its own.
let pendingScroll: number | null = null;
let isQuietStep = false;

/** Records `anchor` for the grid to land, replacing any earlier one; null clears it. */
export function holdAnchor(anchor: ZoomAnchor | null): void {
    pending = anchor;
    pendingScroll = null;
    isQuietStep = false;
}

/** The held record, which is then gone. */
export function takeAnchor(): ZoomAnchor | null {
    const anchor = pending;
    pending = null;

    return anchor;
}

/** Records a pinch's landing: the grid scrolls to exactly `scrollTop` with the step, which plays no dip. */
export function holdLanding(scrollTop: number): void {
    pending = null;
    pendingScroll = scrollTop;
    isQuietStep = true;
}

/** The held landing's scroll, which is then gone. */
export function takeLanding(): number | null {
    const scrollTop = pendingScroll;
    pendingScroll = null;

    return scrollTop;
}

/** Whether the step being drawn is a pinch's landing (which already looks as it will); asked once per step. */
export function takeQuietStep(): boolean {
    const isQuiet = isQuietStep;
    isQuietStep = false;

    return isQuiet;
}

/** Where the scroller must be scrolled for the anchored point to sit at the same place on screen in the new geometry. */
export function anchoredScrollTop(anchor: ZoomAnchor, rowStart: number, rowSize: number): number {
    return Math.max(0, rowStart + anchor.fraction * rowSize - anchor.screenY);
}

function toAnchor(cell: Element, scrollerTop: number, y: number): ZoomAnchor | null {
    const id = cell.getAttribute(SWITCH_ID_ATTRIBUTE);
    const box = cell.getBoundingClientRect();

    if (!id || box.height <= 0) return null;

    const fraction = Math.min(1, Math.max(0, (y - box.top) / box.height));

    return { id, fraction, screenY: y - scrollerTop };
}

/**
 * Reads the screen once: the document under `at`, or without a point (or over nothing) the first one in view, held where
 * its top edge is. "In view" starts at a top edge on screen: a document cut by the top edge of the scroller is only used when
 * none starts below it, because holding the top of a box that is mostly above the edge leaves it entirely above once the rows
 * get shorter. Reads the DOM only, so a document that is not drawn is never anchored.
 */
export function readAnchor(scroller: HTMLElement, at?: { x: number; y: number }): ZoomAnchor | null {
    const scrollerTop = scroller.getBoundingClientRect().top;
    const under = at ? document.elementFromPoint(at.x, at.y)?.closest(CELL_SELECTOR) : null;

    if (at && under) return toAnchor(under, scrollerTop, at.y);

    let cut: Element | null = null;

    for (const cell of Array.from(scroller.querySelectorAll(CELL_SELECTOR))) {
        const box = cell.getBoundingClientRect();

        if (box.bottom <= scrollerTop + 1) continue;

        if (box.top >= scrollerTop - 1) return toAnchor(cell, scrollerTop, box.top);

        cut ??= cell;
    }

    return cut ? toAnchor(cut, scrollerTop, cut.getBoundingClientRect().top) : null;
}
