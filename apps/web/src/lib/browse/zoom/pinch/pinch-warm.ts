import { ZOOM_COLUMNS } from '../zoom-steps';
import { toFaceHtml } from './pinch-cards';
import type { PinchPage } from './pinch-scene';
import { toLevels, toStopLayouts, type StopLayout } from './pinch-geometry';
import { REACH } from './pinch-layers';
import { pinchStops } from './pinch-math';
import { readPinchSettings, spacingOf } from './pinch-settings';

/** Cards one job draws ahead: small enough that an idle slice holds several. */
const CARDS_PER_JOB = 8;

/** The document at the middle of the window, by the rest layout's arithmetic. */
function middleItem(page: PinchPage, layout: StopLayout): number {
    const { scroller, grid, documents } = page;
    const gridTop = grid.getBoundingClientRect().top - scroller.getBoundingClientRect().top - scroller.clientTop + scroller.scrollTop;
    const row = Math.max(0, Math.floor((scroller.scrollTop + scroller.clientHeight / 2 - gridTop) / layout.rowPitch));

    return Math.min(documents.length - 1, row * layout.columns + Math.floor(layout.columns / 2));
}

/** The pinch stops in the order a pinch reaches them: the rest stop, then outwards both ways. */
function byReach(stops: number[], rest: number): number[] {
    return [...stops].sort((a, b) => Math.abs(a - rest) - Math.abs(b - rest));
}

/**
 * Jobs that draw ahead, into the drawn-card cache, every card a pinch starting here would draw: each pinch stop's rows
 * around the middle of the window, as far as a layer reaches. A pinch's first event then only places cached markup.
 */
export function toWarmJobs(page: PinchPage): Array<() => void> {
    const rest = ZOOM_COLUMNS.indexOf(page.columns);

    if (rest < 0 || page.documents.length === 0) return [];

    const layouts = toStopLayouts(page.grid.clientWidth, window.devicePixelRatio || 1);
    const stops = pinchStops(toLevels(layouts, rest), rest, spacingOf(readPinchSettings().stops));
    const middle = middleItem(page, layouts[rest] as StopLayout);
    const height = page.scroller.clientHeight;
    const jobs: Array<() => void> = [];

    for (const k of byReach(stops, rest)) {
        const layout = layouts[k] as StopLayout;
        const half = Math.ceil((height * (0.5 + REACH)) / layout.rowPitch) + 1;
        const row = Math.floor(middle / layout.columns);
        const first = Math.max(0, row - half) * layout.columns;
        const end = Math.min(page.documents.length, (row + half + 1) * layout.columns);

        for (let start = first; start < end; start += CARDS_PER_JOB) {
            const chunk = page.documents.slice(start, Math.min(end, start + CARDS_PER_JOB));

            jobs.push(() => chunk.forEach((document) => toFaceHtml(document, layout, page.cards)));
        }
    }

    return jobs;
}
