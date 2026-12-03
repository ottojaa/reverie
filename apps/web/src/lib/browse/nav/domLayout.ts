import type { NavItem, NavLayout, NavRow } from './geometry.js';

/** Items within this many pixels of the same top edge are one row (a hover lift moves a card by 2px). */
const SAME_ROW_TOLERANCE = 6;

export interface MeasuredDomLayout {
    layout: NavLayout;
    /** The elements of each row of `layout`, for scrolling to it. */
    elements: HTMLElement[][];
}

/** A viewport point as a position in `scroller`'s content: its distance from the scroller's padding box corner, plus how far the content has scrolled. */
export function toContentPoint(scroller: HTMLElement, left: number, top: number): { x: number; y: number } {
    const bounds = scroller.getBoundingClientRect();

    return { x: left - bounds.left - scroller.clientLeft + scroller.scrollLeft, y: top - bounds.top - scroller.clientTop + scroller.scrollTop };
}

/** The rows of a list that is not virtualized, read from where its items are on screen: every `[data-nav-key]` inside `container`. */
export function measureDomLayout(container: HTMLElement): MeasuredDomLayout {
    const origin = container.getBoundingClientRect();
    const measured = Array.from(container.querySelectorAll<HTMLElement>('[data-nav-key]')).map((element) => ({
        element,
        rect: element.getBoundingClientRect(),
    }));
    const sorted = measured.sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);
    const groups: (typeof sorted)[] = [];

    for (const entry of sorted) {
        const group = groups[groups.length - 1];

        if (group && Math.abs(group[0]!.rect.top - entry.rect.top) <= SAME_ROW_TOLERANCE) group.push(entry);
        else groups.push([entry]);
    }

    const rows = groups.map<NavRow>((group) => {
        const items = group
            .sort((a, b) => a.rect.left - b.rect.left)
            .map<NavItem>(({ element, rect }) => {
                const key = element.dataset.navKey ?? '';

                return { key, ids: [key], left: rect.left - origin.left, width: rect.width };
            });
        const top = Math.min(...group.map((entry) => entry.rect.top)) - origin.top;
        const bottom = Math.max(...group.map((entry) => entry.rect.bottom)) - origin.top;

        return { top, height: bottom - top, items };
    });

    return {
        layout: { rows, order: rows.flatMap((row) => row.items.map((item) => item.key)) },
        elements: groups.map((group) => group.map((entry) => entry.element)),
    };
}
