import type { Document } from '@reverie/shared';
import { toDrawnCard, type CardState } from './pinch-cards';
import type { StopLayout } from './pinch-geometry';
import { clamp, toLayerFrame } from './pinch-math';
import './pinch.css';

/** How far beyond the window a layer is drawn, above and below, as a share of the window's height. */
export const REACH = 0.75;
/** How far above the first row a layer's backing reaches: the margin under the files' heading, which is empty. */
const TOP_PAD = 8;

/** What the page looked like when the pinch began, measured once. Screen px unless said otherwise. */
export interface PinchScene {
    documents: readonly Document[];
    /** The scroller's box on screen (its client area): the overlay covers it. */
    frame: { left: number; top: number; width: number; height: number };
    /** The grid's left edge on screen, and its top in the scroller's content (scroll px). */
    gridLeft: number;
    gridTop: number;
    /** Scroll px after the last row's bottom edge: the grid's end padding and the page's. */
    tail: number;
    /** Where the fingers are, and the document under them with how far down its card (0 to 1) they are. */
    fingers: { x: number; y: number };
    item: number;
    along: number;
    cards: CardState;
}

/** One drawn row: moved as one, its cards' backdrops in a strip that stretches them all at once. */
interface DrawnRow {
    row: number;
    el: HTMLElement;
    strip: HTMLElement;
}

/** A stop's layout drawn for this pinch. `shift` is how far it is drawn from where it is at rest, at its own size. */
export interface Layer {
    k: number;
    layout: StopLayout;
    el: HTMLDivElement;
    /** How far it has dissolved in, 0 to 1. */
    op: number;
    /** The scroll it is drawn at: the real grid's scroll when it takes this layout. */
    scroll: number;
    shift: { x: number; y: number };
    /** The fingers' row in this layout's rows (fractional): rows move towards or away from it, not from row 0. */
    fingerRow: number;
    rows: DrawnRow[];
    /** The cards' text lines (name, then size and date) and the second lines alone. */
    footers: HTMLElement[];
    metas: HTMLElement[];
    /** What was last written, so a frame writes only what changed. */
    written: { k: number; ky: number; footer: string; meta: string };
    /** The text half of a dissolve (0 to 1). */
    textOpacity: number;
    /** The first row's top at rest and the zoom's origin (layer px), and where that row's top was last painted (overlay px). */
    y0: number;
    originY: number;
    top: number;
}

function rowsOf(scene: PinchScene, layout: StopLayout): number {
    return Math.ceil(scene.documents.length / layout.columns);
}

/** The deepest the scroller can scroll with this layout. */
function maxScrollOf(scene: PinchScene, layout: StopLayout): number {
    return Math.max(0, scene.gridTop + rowsOf(scene, layout) * layout.rowPitch - layout.gap + scene.tail - scene.frame.height);
}

/**
 * Where the layout of `layout` goes so its cards sit on those of `from` when the zoom reaches its size (`ratio`, its
 * size against `from`'s): its columns on `from`'s, brought to within half a card of its own; its rows so that the point
 * under the fingers is where it is in `from`, as far as the folder's ends allow.
 */
export function placeLayer(scene: PinchScene, layout: StopLayout, from: Layer, ratio: number): { scroll: number; shift: { x: number; y: number } } {
    const { fingers, frame, gridLeft, gridTop, item, along } = scene;
    const x0 = fingers.x + (gridLeft + from.shift.x - fingers.x) * ratio - gridLeft;
    const shiftX = x0 - Math.round(x0 / layout.pitch) * layout.pitch;
    const fromRow = Math.floor(item / from.layout.columns);
    const fromPoint = frame.top + gridTop + fromRow * from.layout.rowPitch - from.scroll + from.shift.y + along * from.layout.height;
    const target = fingers.y + (fromPoint - fingers.y) * ratio - along * layout.height;
    const rowTop = frame.top + gridTop + Math.floor(item / layout.columns) * layout.rowPitch;
    const scroll = clamp(rowTop - target, 0, maxScrollOf(scene, layout));

    return { scroll, shift: { x: shiftX, y: target - (rowTop - scroll) } };
}

/** The rows `first` to `end` of a layout as HTML: per row, its backdrops' strip, then its cards. */
function toRowsHtml(scene: PinchScene, layout: StopLayout, first: number, end: number, y: (row: number) => number, state: CardState): string {
    const parts: string[] = [];
    const left0 = scene.gridLeft - scene.frame.left;

    for (let row = first; row < end; row++) {
        const backdrops: string[] = [];
        const faces: string[] = [];

        for (let column = 0; column < layout.columns; column++) {
            const document = scene.documents[row * layout.columns + column];

            if (!document) break;

            const card = toDrawnCard(document, layout, left0 + column * layout.pitch, state);

            backdrops.push(card.backdrop);
            faces.push(card.face);
        }

        parts.push(`<div class="pz-row" style="top:${y(row)}px"><div class="pz-strip">${backdrops.join('')}</div>${faces.join('')}</div>`);
    }

    return parts.join('');
}

/**
 * Stop `k`'s layout drawn once, exactly as the real grid is at that stop and scroll, on an opaque backing as wide as the
 * window, so only what lies outside it shows from the layout underneath. Only the rows that can come into view while it
 * is on screen are drawn. Placed in `overlay` under every sparser layout already there.
 */
export function drawLayer(
    scene: PinchScene,
    overlay: HTMLElement,
    layers: Map<number, Layer>,
    k: number,
    layout: StopLayout,
    place: { scroll: number; shift: { x: number; y: number } },
    hoverId: string | null,
): Layer {
    const { frame, gridTop } = scene;
    const { rowPitch, gap } = layout;
    const rows = rowsOf(scene, layout);
    const reach = frame.height * REACH;
    const y = (row: number) => gridTop + row * rowPitch - place.scroll;
    const first = Math.max(0, Math.floor((place.scroll - gridTop - reach) / rowPitch));
    let end = first;

    while (end < rows && end * rowPitch < place.scroll - gridTop + frame.height + reach) end++;

    const top = first === 0 ? y(0) - TOP_PAD : y(first) - gap / 2;
    const bottom = end === rows ? y(rows) - gap + scene.tail : y(end) - gap / 2;
    const el = window.document.createElement('div');

    el.className = 'pz-layer';
    el.dataset.columns = String(layout.columns);
    el.style.width = `${frame.width}px`;
    el.style.height = `${frame.height}px`;
    el.style.transformOrigin = `${scene.fingers.x - frame.left}px ${scene.fingers.y - frame.top}px`;
    el.style.opacity = '0';
    el.innerHTML =
        `<div class="pz-backing bg-background" style="top:${top}px;width:${frame.width}px;height:${bottom - top}px"></div>` +
        toRowsHtml(scene, layout, first, end, y, { ...scene.cards, hoverId });

    const above = [...layers.values()].filter((layer) => layer.k > k).sort((a, b) => a.k - b.k)[0];

    overlay.insertBefore(el, above?.el ?? null);

    const rowEls = Array.from(el.children).slice(1) as HTMLElement[];
    const footers = Array.from(el.querySelectorAll<HTMLElement>('[data-card-footer]'));
    const layer: Layer = {
        k,
        layout,
        el,
        op: 0,
        scroll: place.scroll,
        shift: place.shift,
        fingerRow: (scene.fingers.y - frame.top - place.shift.y - y(0)) / rowPitch,
        rows: rowEls.map((rowEl, i) => ({ row: first + i, el: rowEl, strip: rowEl.firstElementChild as HTMLElement })),
        footers,
        metas: footers.map((footer) => footer.children[1]).filter((meta): meta is HTMLElement => meta instanceof HTMLElement),
        written: { k: Number.NaN, ky: Number.NaN, footer: '', meta: '' },
        textOpacity: 1,
        y0: y(0),
        originY: scene.fingers.y - frame.top,
        top: y(0) + place.shift.y,
    };

    layers.set(k, layer);

    return layer;
}

/**
 * One frame of a layer at scale `s` with its rows `spacing` apart on screen and the whole zoom moved by `t`. Only
 * transforms and opacities are written, each on the element it moves, and only when they change: a custom property on
 * the layer would restyle every element of every card.
 */
export function paintLayer(layer: Layer, s: number, spacing: number, t: { x: number; y: number }): void {
    const frame = toLayerFrame(layer.layout, s, spacing, layer.fingerRow);
    const { el, shift, written } = layer;

    el.style.transform = `translate(${shift.x * s + t.x}px, ${shift.y * s + t.y}px) scale(${s})`;
    layer.top = layer.originY + (layer.y0 + frame.c - layer.originY) * s + shift.y * s + t.y;

    // Rows move by k per row from the fingers' row; each row's backdrops stretch to the row spacing (the gaps stay).
    if (frame.k !== written.k || frame.ky !== written.ky) {
        for (const row of layer.rows) {
            row.el.style.transform = `translateY(${(row.row - layer.fingerRow) * frame.k}px)`;
            row.strip.style.transform = `scaleY(${frame.ky})`;
        }

        written.k = frame.k;
        written.ky = frame.ky;
    }

    // Text lines at reading size (counter-scaled), fading as their room runs out and in the dissolve's text half. The
    // detail line only shows once the name has all its room, so the name's fade can sit on the whole block.
    const footer = `scale(${frame.inv})|${frame.nameOpacity * layer.textOpacity}`;

    if (footer !== written.footer) {
        const [transform, opacity] = footer.split('|') as [string, string];

        for (const each of layer.footers) {
            each.style.transform = transform;
            each.style.opacity = opacity;
        }

        written.footer = footer;
    }

    const meta = String(frame.nameOpacity < 1 ? 0 : frame.metaOpacity);

    if (meta !== written.meta) {
        for (const each of layer.metas) each.style.opacity = meta;

        written.meta = meta;
    }
}

/** Sets a layer's share of the dissolve's text half; it shows on the next paint. */
export function setTextOpacity(layer: Layer, value: number): void {
    layer.textOpacity = value;
}
