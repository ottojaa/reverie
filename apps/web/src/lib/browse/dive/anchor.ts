import { findScroller, toAreaUnderHeader, toVisibleArea } from './freeze.js';
import type { DivePages, Flight, Rect, SceneTile, ScenePictures } from './styles/style.js';

/** The marks the folder page puts on what the dive looks up. */
const PICTURE_OF = 'data-picture-of';
const TILE_PICTURES = '[data-tile-pictures]';
const TILE_LOADING = '[data-tile-loading]';
const CONTENT = '[data-folder-id], [data-document-card]';

/** Above the raised page (11), below the selection bar (20). */
const STAGE_Z_INDEX = '12';

/** What `findTile` knows of a tile that the pictures need and the styles do not. */
export interface FoundTile extends SceneTile {
    /** The element the pictures are in; null for a list row. */
    source: HTMLElement | null;
    /** The tile's pictures, in order. */
    cells: HTMLElement[];
}

export function toRect(box: Rect): Rect {
    return { left: box.left, top: box.top, width: box.width, height: box.height };
}

/** The scroller's visible area, or the document's when there is no scroller. */
export function toView(): Rect {
    const scroller = findScroller();

    return scroller ? toVisibleArea(scroller) : toRect(document.documentElement.getBoundingClientRect());
}

/**
 * The visible area under the header of the page that has arrived: the box the old page's copy or the preview is clipped
 * to when there is one, else what is under the live page's own header.
 */
export function toArea(pages: DivePages, view: Rect): Rect {
    const clip = pages.leaving.closest('[data-dive-ghost]') ?? pages.arriving.closest('[data-dive-preview]');

    if (clip) return toRect(clip.getBoundingClientRect());

    const scroller = findScroller();
    const page = pages.leaving.isConnected ? pages.leaving : pages.arriving;

    return scroller && page.isConnected ? toAreaUnderHeader(page, scroller) : view;
}

function isOnScreen(box: Rect, view: Rect): boolean {
    return box.left < view.left + view.width && box.left + box.width > view.left && box.top < view.top + view.height && box.top + box.height > view.top;
}

/** The part of `box` inside `area`; the box itself when none of it is. */
function toClamped(box: Rect, area: Rect): Rect {
    const left = Math.max(box.left, area.left);
    const top = Math.max(box.top, area.top);
    const right = Math.min(box.left + box.width, area.left + area.width);
    const bottom = Math.min(box.top + box.height, area.top + area.height);

    return right > left && bottom > top ? { left, top, width: right - left, height: bottom - top } : box;
}

/** The folder's tile or row on the parent side, as it sits now; null when it is not on screen. */
export function findTile(pages: DivePages, view: Rect, area: Rect): FoundTile | null {
    if (!pages.folderId) return null;

    const parent = pages.way === 'in' ? pages.leaving : pages.arriving;
    const element = Array.from(parent.querySelectorAll('[data-folder-id]')).find((candidate) => candidate.getAttribute('data-folder-id') === pages.folderId);

    if (!element) return null;

    const box = toRect(element.getBoundingClientRect());

    if (!isOnScreen(box, view)) return null;

    const source = element.querySelector<HTMLElement>(TILE_PICTURES);
    const picture = source ? toRect(source.getBoundingClientRect()) : box;

    return {
        box,
        picture: toClamped(picture, area),
        gap: source ? Number.parseFloat(getComputedStyle(source).columnGap) || 0 : 0,
        source,
        cells: source ? Array.from(source.querySelectorAll<HTMLElement>(`[${PICTURE_OF}]`)) : [],
    };
}

/** Whether `page` has shown any of its folders or files yet. */
export function hasContent(page: HTMLElement): boolean {
    return page.querySelector(CONTENT) !== null;
}

/** Whether the tile still waits for its pictures. */
export function isLoading(tile: FoundTile): boolean {
    return tile.source?.querySelector(TILE_LOADING) != null;
}

/** A copy that carries none of the marks the dive looks things up by. */
function toCopy(element: HTMLElement): HTMLElement {
    const copy = element.cloneNode(true) as HTMLElement;

    for (const marked of [copy, ...Array.from(copy.querySelectorAll<HTMLElement>(`[${PICTURE_OF}], ${TILE_PICTURES}`))]) {
        marked.removeAttribute(PICTURE_OF);
        marked.removeAttribute('data-tile-pictures');
    }

    return copy;
}

/**
 * The copies of a tile's pictures a dive works with, made once: the stage, the still copy, and one copy per picture (in
 * `clones`, with the document each shows in `documents`).
 */
export interface Pictures extends ScenePictures {
    clones: HTMLElement[];
    documents: string[];
}

export function createPictures(tile: FoundTile): Pictures | null {
    if (!tile.source || tile.cells.length === 0) return null;

    const stage = document.createElement('div');

    Object.assign(stage.style, { position: 'fixed', overflow: 'hidden', pointerEvents: 'none', zIndex: STAGE_Z_INDEX });
    stage.setAttribute('inert', '');
    stage.setAttribute('aria-hidden', 'true');
    stage.dataset.diveStage = '';

    return { stage, still: toCopy(tile.source), clones: tile.cells.map(toCopy), documents: tile.cells.map((cell) => cell.getAttribute(PICTURE_OF) ?? '') };
}

/** Lays the stage over the area. */
export function placeStage(stage: HTMLElement, area: Rect): void {
    Object.assign(stage.style, { left: `${area.left}px`, top: `${area.top}px`, width: `${area.width}px`, height: `${area.height}px` });
}

/**
 * The file's card on `child` that shows document `id`, as far as it is on screen under the header. A cell of a subfolder's
 * tile is not one: those pictures are fetched after the cards are drawn, so a flight to one would happen or not by
 * how that race went.
 */
function findCard(child: HTMLElement, id: string, area: Rect): HTMLElement | null {
    const cards = Array.from(child.querySelectorAll<HTMLElement>(`[${PICTURE_OF}]`));

    return (
        cards.find((card) => card.getAttribute(PICTURE_OF) === id && !card.closest(TILE_PICTURES) && isOnScreen(toRect(card.getBoundingClientRect()), area)) ??
        null
    );
}

/** The picture's flight from where it is now to where it goes now; either end that the page no longer has is the one `before` had. */
function toFlight(clone: HTMLElement, origin: HTMLElement | undefined, target: HTMLElement | null, before: Flight | undefined): Flight | null {
    const start = origin ? { origin, from: toRect(origin.getBoundingClientRect()) } : before && { origin: before.origin, from: before.from };
    const end = target
        ? { target, to: toRect(target.getBoundingClientRect()), radius: getComputedStyle(target).borderRadius }
        : before && { target: before.target, to: before.to, radius: before.radius };

    return start && end ? { clone, ...start, ...end } : null;
}

/**
 * Every picture of the tile with the file's card that shows the same document on `child`: all of them, or none. A
 * document that the new page shows only as a cell of a subfolder's tile (a folder's tile shows its subtree's newest
 * pictures) has no card, so with one of those none fly. One picture with no card on screen (the page has not drawn it,
 * it is scrolled away) and none fly either, unless the pictures already fly: `last` is then the flights as they were, and
 * each picture keeps whichever end the page no longer shows (its cell on the tile when the parent is redrawing it, its
 * card), so with `last` the list always has one flight per picture, however much of the page is gone. The pictures are
 * the clones, made once and found again by the document they show.
 */
export function resolveFlights(pictures: Pictures, tile: FoundTile, child: HTMLElement, area: Rect, last: Flight[] = []): Flight[] {
    const flights: Flight[] = [];

    for (const [index, clone] of pictures.clones.entries()) {
        const id = pictures.documents[index] ?? '';
        const origin = tile.cells.find((cell) => cell.getAttribute(PICTURE_OF) === id);
        const flight = toFlight(clone, origin, findCard(child, id, area), last[index]);

        if (!flight) return [];

        flights.push(flight);
    }

    return flights;
}
