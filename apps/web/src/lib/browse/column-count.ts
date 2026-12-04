import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { useScrollContainer } from '@/lib/ScrollContainerContext';
import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

const COL_DEBOUNCE_MS = 80;
const HYSTERESIS = 20; // px buffer at breakpoints to prevent bounce
/** Browse wraps its grids in p-6 (24px each side): a grid is its scroller minus this twice. */
export const CONTENT_PADDING_X = 24;

// Module-scoped so it survives unmount: on a back-navigation remount it seeds the exact previous layout, so the grid's
// total size is correct on the first render and the router's scroll restoration isn't clamped by a briefly too short grid.
let cachedGridWidth = 0;

/**
 * Cards per row for a grid `width` wide (the window minus the 256px sidebar and the page padding): five in a 1440px
 * window (a 1136px grid), six in a 1920px one (1616px). With `prevCols`, it resists dropping below a breakpoint until the
 * width is clearly under it.
 */
export function getColumnCount(width: number, prevCols?: number): number {
    const raw = (() => {
        if (width >= 1500) return 6;

        if (width >= 1100) return 5;

        if (width >= 1024) return 4;

        if (width >= 768) return 3;

        if (width >= 640) return 2;

        return 1;
    })();

    if (prevCols === undefined) return raw;

    if (raw < prevCols) {
        const thresholds: Record<number, number> = { 6: 1500, 5: 1100, 4: 1024, 3: 768, 2: 640 };
        const threshold = thresholds[prevCols];

        if (threshold != null && width >= threshold - HYSTERESIS) return prevCols;
    }

    return raw;
}

/**
 * The element's width and how many cards fit in it, kept in step as it resizes (a short debounce, so dragging the window
 * edge does not re-lay-out every frame). One column on a touch-first device. The element must be mounted for as long as
 * the component is: the hook measures it once, when it mounts.
 */
export function useColumnCount(ref: RefObject<HTMLElement | null>): { columns: number; width: number } {
    const scrollContainerRef = useScrollContainer();
    const isMobile = useIsMobile();
    // Seed from the widest synchronous source: the cached width, or the persistent <main> minus its padding.
    const [width, setWidth] = useState(() => {
        if (typeof window === 'undefined') return 0;

        const main = scrollContainerRef.current;

        return Math.floor(cachedGridWidth || (main ? main.clientWidth - CONTENT_PADDING_X * 2 : window.innerWidth));
    });
    const [columns, setColumns] = useState(() => (isMobile ? 1 : getColumnCount(width)));
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useLayoutEffect(() => {
        const el = ref.current;

        if (!el) return;

        let latestWidth = 0;

        const observer = new ResizeObserver((entries) => {
            const entry = entries[0];

            if (!entry) return;

            cachedGridWidth = entry.contentRect.width;
            latestWidth = entry.contentRect.width;

            if (debounceRef.current) clearTimeout(debounceRef.current);

            debounceRef.current = setTimeout(() => {
                debounceRef.current = null;
                setWidth(Math.floor(latestWidth));
                setColumns((prev) => (isMobile ? 1 : getColumnCount(latestWidth, prev)));
            }, COL_DEBOUNCE_MS);
        });

        const rect = el.getBoundingClientRect();
        cachedGridWidth = rect.width;
        setWidth(Math.floor(rect.width));
        setColumns(isMobile ? 1 : getColumnCount(rect.width));
        observer.observe(el);

        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current);

            observer.disconnect();
        };
    }, [ref, isMobile]);

    return { columns, width };
}
