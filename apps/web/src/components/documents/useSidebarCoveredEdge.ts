import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * The selection bar spans the whole window behind the sidebar, and its content row is centred, so on a window narrower
 * than about 1808px the row's first item (the "N selected" count) starts left of the page content: from 1760px down it
 * lies under the sidebar. This returns the left padding that puts the count at the page header's left edge, or null
 * while the count already starts at or right of that edge, and when no sidebar sits beside the page (a narrow window
 * keeps it as a drawer, and the bar stays as it is).
 *
 * Measured rather than computed, so it follows the sidebar's width (wider on touch screens) and the page's padding.
 * `row` is the bar's content row; its right padding is the inset the count normally keeps from the row's left end.
 */
export function useSidebarCoveredEdge(frameRef: RefObject<HTMLElement | null>, row: HTMLElement | null): number | null {
    const [inset, setInset] = useState<number | null>(null);

    useLayoutEffect(() => {
        const frame = frameRef.current;

        if (!frame || !row) return;

        const measure = () => {
            const hasSidebar = frame.getBoundingClientRect().left > 0;
            const header = frame.querySelector('[data-page-header]');
            const rowLeft = row.getBoundingClientRect().left;
            const countLeft = rowLeft + parseFloat(getComputedStyle(row).paddingRight);
            const contentLeft = header?.getBoundingClientRect().left ?? 0;
            const isBehind = hasSidebar && countLeft < contentLeft;

            setInset(isBehind ? contentLeft - rowLeft : null);
        };

        measure();

        // The frame's width changes with the window and with the sidebar going in or out of the page.
        const observer = new ResizeObserver(measure);
        observer.observe(frame);

        return () => observer.disconnect();
    }, [frameRef, row]);

    return inset;
}
