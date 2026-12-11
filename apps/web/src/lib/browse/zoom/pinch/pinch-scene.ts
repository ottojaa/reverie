import type { Document } from '@reverie/shared';
import type { CardState } from './pinch-cards';
import type { StopLayout } from './pinch-geometry';
import type { PinchScene } from './pinch-layers';
import { clamp } from './pinch-math';

/** What the page lends a pinch when it begins. */
export interface PinchPage {
    scroller: HTMLElement;
    /** The real grid's root (`data-zoom-grid`), hidden while the drawn layouts stand in for it. */
    grid: HTMLElement;
    documents: readonly Document[];
    /** The column count at rest. */
    columns: number;
    cards: Omit<CardState, 'hoverId'>;
    /** The real grid takes `columns` and `scrollTop` (exactly, with no step animation). */
    land(columns: number, scrollTop: number): void;
    /** Reduced motion: one step to `columns`, held at the point `at`, as the slider steps. */
    step(columns: number, at: { x: number; y: number }): void;
}

/** The card the pointer is over in the real grid, which shows its hover look. */
export function hoveredId(grid: HTMLElement): string | null {
    return grid.querySelector('[data-document-card]:hover')?.getAttribute('data-document-card') ?? null;
}

/**
 * How tall the scroller's content is. Content shorter than the window is stretched to the window's height (its root is
 * `min-h-full`), and that stretch is not room below the files the page keeps once they grow: it is measured unstretched.
 */
function contentHeightOf(scroller: HTMLElement): number {
    const content = scroller.firstElementChild;

    if (scroller.scrollHeight > scroller.clientHeight || !(content instanceof HTMLElement)) return scroller.scrollHeight;

    const saved = content.style.minHeight;

    content.style.minHeight = '0px';
    const height = content.getBoundingClientRect().height + (Number.parseFloat(getComputedStyle(scroller).paddingBottom) || 0);
    content.style.minHeight = saved;

    return height;
}

/** The page measured once, at the pinch's first event: nothing is measured again until it lands. */
export function toScene(page: PinchPage, layout: StopLayout, fingers: { x: number; y: number }): PinchScene {
    const { scroller, grid, documents } = page;
    const box = scroller.getBoundingClientRect();
    const gridBox = grid.getBoundingClientRect();
    const frame = { left: box.left + scroller.clientLeft, top: box.top + scroller.clientTop, width: scroller.clientWidth, height: scroller.clientHeight };
    const gridTop = gridBox.top - frame.top + scroller.scrollTop;
    const rows = Math.ceil(documents.length / layout.columns);
    const tail = contentHeightOf(scroller) - gridTop - (rows * layout.rowPitch - layout.gap);
    // The card under the fingers, by the layout's arithmetic: its row and column, kept to a card that exists.
    const y = fingers.y - frame.top + scroller.scrollTop - gridTop;
    const row = clamp(Math.floor(y / layout.rowPitch), 0, Math.max(0, rows - 1));
    const column = clamp(Math.floor((fingers.x - gridBox.left) / layout.pitch), 0, layout.columns - 1);
    const item = Math.min(documents.length - 1, row * layout.columns + column);
    const itemRow = Math.floor(item / layout.columns);

    return {
        documents,
        frame,
        gridLeft: gridBox.left,
        gridTop,
        tail,
        fingers,
        item,
        along: clamp((y - itemRow * layout.rowPitch) / layout.height, 0, 1),
        cards: { ...page.cards, hoverId: null },
    };
}
