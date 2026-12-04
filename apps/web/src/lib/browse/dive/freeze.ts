/** The id of the element that scrolls the page's content (Layout's `<main>`). */
export const SCROLLER_ID = 'main-scroll-area';

/** Above the page, below the selection bar (z-20) and the upload button (z-30). */
const GHOST_Z_INDEX = '10';

export interface Ghost {
    /** What animates: a box the size of the scroller's visible area, so its centre is the centre of what the eye sees. */
    box: HTMLElement;
    /** Clips again under the header of `page` (the live page that has arrived), which may be taller or shorter than the old one. */
    reclip(page: HTMLElement): void;
    remove(): void;
}

export function findScroller(): HTMLElement | null {
    return document.getElementById(SCROLLER_ID);
}

/** Marks the block that holds a page's header, which sits above the content a dive moves (`BrowseFrame`). */
const HEADER_SELECTOR = ':scope > [data-page-header]';

/** A box, in viewport pixels. */
interface Box {
    left: number;
    top: number;
}

/**
 * Where `element`'s border box starts, as if it had no transform: a transform changes what `getBoundingClientRect`
 * says, and the dive's origin and its copy need the place the content sits at rest. It is the offset parent's box plus
 * the element's own offset; without an offset parent (a detached or hidden element) it is the plain rect.
 */
export function toRestingBox(element: HTMLElement): Box {
    const host = element.offsetParent;

    if (!(host instanceof HTMLElement)) return element.getBoundingClientRect();

    const hostRect = host.getBoundingClientRect();

    return { left: hostRect.left + host.clientLeft + element.offsetLeft, top: hostRect.top + host.clientTop + element.offsetTop };
}

/** The scroller's visible area, in viewport pixels. */
export function toVisibleArea(scroller: HTMLElement): { left: number; top: number; width: number; height: number } {
    const view = scroller.getBoundingClientRect();

    return { left: view.left + scroller.clientLeft, top: view.top + scroller.clientTop, width: scroller.clientWidth, height: scroller.clientHeight };
}

/**
 * Where what moves must start: the bottom of the page's header when it is on screen, else the top of the visible area.
 * A header scrolled out of view has nothing to protect.
 */
function toClipTop(page: HTMLElement, area: { top: number; height: number }): number {
    const header = page.parentElement?.querySelector(HEADER_SELECTOR);

    if (!header) return area.top;

    return Math.min(Math.max(header.getBoundingClientRect().bottom, area.top), area.top + area.height);
}

/** Where the clip sits (viewport pixels) and where, inside it, the visible area itself is. */
export interface ClipGeometry {
    clip: { left: number; top: number; width: number; height: number };
    box: { top: number; width: number; height: number };
}

/** The clip over the visible area under `page`'s header, and the box where the visible area itself is within it. */
export function toClipGeometry(page: HTMLElement, scroller: HTMLElement): ClipGeometry {
    const area = toVisibleArea(scroller);
    const clipTop = toClipTop(page, area);

    return {
        clip: { left: area.left, top: clipTop, width: area.width, height: area.top + area.height - clipTop },
        box: { top: area.top - clipTop, width: area.width, height: area.height },
    };
}

/** The visible area under `page`'s header, in viewport pixels. */
export function toAreaUnderHeader(page: HTMLElement, scroller: HTMLElement): { left: number; top: number; width: number; height: number } {
    return toClipGeometry(page, scroller).clip;
}

/** Puts `clip` and `box` where `toClipGeometry` says. */
export function placeClip(clip: HTMLElement, box: HTMLElement, geometry: ClipGeometry): void {
    Object.assign(clip.style, {
        left: `${geometry.clip.left}px`,
        top: `${geometry.clip.top}px`,
        width: `${geometry.clip.width}px`,
        height: `${geometry.clip.height}px`,
    });
    Object.assign(box.style, { top: `${geometry.box.top}px`, width: `${geometry.box.width}px`, height: `${geometry.box.height}px` });
}

function place(clip: HTMLElement, box: HTMLElement, page: HTMLElement, scroller: HTMLElement): void {
    placeClip(clip, box, toClipGeometry(page, scroller));
}

/**
 * A still copy of `page` (the content under the page header), as it looks now, for the old page to leave by while the
 * live one arrives (or the other way round). It is inert and hidden from assistive technology, takes no pointer, has no
 * background of its own (the page's colour is the only one, so nothing flashes), and carries no ids.
 *
 * Two boxes: `clip` covers the visible area under the header and never moves, so nothing of the copy is ever drawn over
 * the header, however far an animation grows it; `box` inside it is the visible area itself, and what animates, so its
 * centre is the centre of what the eye sees.
 *
 * The copy is of the page's content, not of its look right now: whatever animation runs on `page` is not in it, and its
 * place is the one `page` has at rest.
 */
export function freezePage(page: HTMLElement, scroller: HTMLElement): Ghost {
    const clip = document.createElement('div');
    const box = document.createElement('div');
    const copy = page.cloneNode(true) as HTMLElement;

    Object.assign(clip.style, { position: 'fixed', overflow: 'hidden', pointerEvents: 'none', zIndex: GHOST_Z_INDEX });
    Object.assign(box.style, { position: 'absolute', left: '0', overflow: 'hidden' });
    // In flow, not absolute: the first block inside has a top margin that collapses out of the live page, and the
    // copy's place is corrected below by what it measures, whichever way those margins fall.
    Object.assign(copy.style, { position: 'relative', width: `${page.offsetWidth}px`, transformOrigin: '', visibility: '' });
    clip.setAttribute('inert', '');
    clip.setAttribute('aria-hidden', 'true');
    clip.dataset.diveGhost = '';
    // What the arriving page's header is not part of: a dive that moves the old page's copy finds it by this.
    copy.dataset.diveCopy = '';

    for (const element of [copy, ...Array.from(copy.querySelectorAll('[id]'))]) element.removeAttribute('id');

    box.append(copy);
    clip.append(box);
    place(clip, box, page, scroller);
    document.body.append(clip);

    const rest = toRestingBox(page);
    const placed = copy.getBoundingClientRect();

    copy.style.left = `${rest.left - placed.left}px`;
    copy.style.top = `${rest.top - placed.top}px`;

    return { box, reclip: (live) => place(clip, box, live, scroller), remove: () => clip.remove() };
}

/** The point of `page` (its own coordinates) that is the centre of what the scroller shows. */
export function visibleCentre(page: HTMLElement, scroller: HTMLElement): { x: number; y: number } {
    const area = toVisibleArea(scroller);
    const rest = toRestingBox(page);

    return { x: area.left + area.width / 2 - rest.left, y: area.top + area.height / 2 - rest.top };
}
