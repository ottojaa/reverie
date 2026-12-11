import type { Layer } from './pinch-layers';
import { toEased } from './pinch-math';

/**
 * The page above the files (its heading, the folders, the "Files" title), carried on the drawn grid's top edge while a
 * pinch is on, so it stays where the files begin and is already in place when the real grid takes over. Only those
 * elements move, each by a transform: the scroller and anything fixed inside it stay put.
 */
export interface Heading {
    items: Array<{ el: HTMLElement; saved: string }>;
    dy: number;
}

/** Everything before the grid in the scroller's content: the earlier siblings of the grid and of each of its ancestors. */
export function toHeading(grid: HTMLElement, scroller: HTMLElement): Heading {
    const items: Heading['items'] = [];

    for (let el: HTMLElement | null = grid; el && el !== scroller; el = el.parentElement) {
        for (let before = el.previousElementSibling; before; before = before.previousElementSibling) {
            if (before instanceof HTMLElement) items.push({ el: before, saved: before.style.transform });
        }
    }

    return { items, dy: 0 };
}

/**
 * Where the drawn files begin (overlay px): the top edge of the layout on top, blended with the one under it as it
 * dissolves in, so the edge never jumps when a layout swaps.
 */
export function drawnTopOf(layers: Iterable<Layer>): number | null {
    const on = [...layers].filter((layer) => layer.op > 0).sort((a, b) => b.k - a.k);
    const [top, under] = on;

    if (!top) return null;

    if (!under) return top.top;

    const share = toEased(top.op);

    return top.top * share + under.top * (1 - share);
}

/**
 * Moves the heading so it ends where the drawn files begin (`drawnTop`), the real grid's top being `realTop` (both
 * overlay px). Out of view it stays out of view without being written again.
 */
export function moveHeading(heading: Heading, drawnTop: number, realTop: number): void {
    const dy = drawnTop <= 0 && realTop <= 0 ? 0 : Math.max(drawnTop, 0) - realTop;

    if (Math.abs(dy - heading.dy) < 0.01) return;

    heading.dy = dy;

    for (const { el, saved } of heading.items) el.style.transform = dy === 0 ? saved : `translateY(${dy}px) ${saved}`.trim();
}

/** Puts the heading back where the page has it. */
export function restoreHeading(heading: Heading): void {
    for (const { el, saved } of heading.items) el.style.transform = saved;

    heading.dy = 0;
}
