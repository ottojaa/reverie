import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * The selection bar spans the whole window behind the sidebar, and its content row is centred, so on a window narrower
 * than about 1760px the row's first item (the "N selected" count) lies under the sidebar. This returns the window x
 * where the page content starts (the page header's left edge) while the count is covered, and 0 otherwise: no sidebar
 * beside the page (a narrow window keeps it as a drawer), or the count already clear of it.
 *
 * Measured rather than computed, so it follows the sidebar's width (wider on touch screens) and the page's padding.
 * `row` is the bar's content row; its right padding is the inset the count normally keeps from the row's left end.
 */
export function useSidebarCoveredEdge(frameRef: RefObject<HTMLElement | null>, row: HTMLElement | null): number {
    const [edge, setEdge] = useState(0);

    useLayoutEffect(() => {
        const frame = frameRef.current;

        if (!frame || !row) return;

        const measure = () => {
            const sidebarWidth = frame.getBoundingClientRect().left;
            const header = frame.querySelector('[data-page-header]');
            const countLeft = row.getBoundingClientRect().left + parseFloat(getComputedStyle(row).paddingRight);
            const isCovered = header != null && countLeft < sidebarWidth;

            setEdge(isCovered ? Math.round(header.getBoundingClientRect().left) : 0);
        };

        measure();

        // The frame's width changes with the window and with the sidebar going in or out of the page.
        const observer = new ResizeObserver(measure);
        observer.observe(frame);

        return () => observer.disconnect();
    }, [frameRef, row]);

    return edge;
}
