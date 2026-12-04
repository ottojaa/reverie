/** The id of the element that scrolls the page's content (Layout's `<main>`). */
export const SCROLLER_ID = 'main-scroll-area';

/** Above the page, below the selection bar (z-20) and the upload button (z-30). */
const GHOST_Z_INDEX = '10';

export interface Ghost {
    /** What animates: a box over the scroller's visible area, so its centre is the centre of what the eye sees. */
    box: HTMLElement;
    remove(): void;
}

export function findScroller(): HTMLElement | null {
    return document.getElementById(SCROLLER_ID);
}

/**
 * A still copy of `page`, as it looks now, in a box over the scroller's visible area, for the old page to leave by
 * while the live one arrives (or the other way round). It is inert and hidden from assistive technology, takes no
 * pointer, has no background of its own (the page's colour is the only one, so nothing flashes), and carries no ids.
 *
 * The copy is of the page's content, not of its look right now: whatever animation runs on `page` is not in it, and
 * `page`'s box is measured through its parent, because a transform changes what `getBoundingClientRect` says.
 */
export function freezePage(page: HTMLElement, scroller: HTMLElement): Ghost {
    const view = scroller.getBoundingClientRect();
    const host = (page.parentElement ?? page).getBoundingClientRect();
    const box = document.createElement('div');
    const copy = page.cloneNode(true) as HTMLElement;

    Object.assign(box.style, {
        position: 'fixed',
        left: `${view.left + scroller.clientLeft}px`,
        top: `${view.top + scroller.clientTop}px`,
        width: `${scroller.clientWidth}px`,
        height: `${scroller.clientHeight}px`,
        overflow: 'hidden',
        pointerEvents: 'none',
        zIndex: GHOST_Z_INDEX,
    });
    Object.assign(copy.style, {
        position: 'absolute',
        left: `${host.left - view.left - scroller.clientLeft}px`,
        top: `${host.top - view.top - scroller.clientTop}px`,
        width: `${page.offsetWidth}px`,
        transformOrigin: '',
        visibility: '',
    });
    box.setAttribute('inert', '');
    box.setAttribute('aria-hidden', 'true');
    box.dataset.diveGhost = '';

    for (const element of [copy, ...Array.from(copy.querySelectorAll('[id]'))]) element.removeAttribute('id');

    box.append(copy);
    document.body.append(box);

    return { box, remove: () => box.remove() };
}

/** The point of `page` (its own coordinates) that is the centre of what the scroller shows. */
export function visibleCentre(page: HTMLElement, scroller: HTMLElement): { x: number; y: number } {
    const view = scroller.getBoundingClientRect();
    const host = (page.parentElement ?? page).getBoundingClientRect();

    return {
        x: view.left + scroller.clientLeft + scroller.clientWidth / 2 - host.left,
        y: view.top + scroller.clientTop + scroller.clientHeight / 2 - host.top,
    };
}
