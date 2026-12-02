import type { BrowseLayout } from '@/lib/browse/browse-layout';
import { buildGridRows } from '@/lib/browse/grid-rows';
import type { SwitchOrigins } from '@/lib/browse/grid-switch';
import { packJustifiedRows, TILE_GAP, tileColumns, tileSize } from '@/lib/browse/justified-rows';
import { useFetchNearEnd } from '@/lib/hooks/useFetchNearEnd';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { useRestoredScroll } from '@/lib/hooks/useRestoredScroll';
import { useScrollContainer } from '@/lib/ScrollContainerContext';
import { useUpload } from '@/lib/upload';
import type { Document } from '@reverie/shared';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DocumentGridRow } from './DocumentGridRow';

const GAP = 16; // gap-4 = 1rem = 16px
const CARD_BORDER = 1; // border on each side of a card
const CARD_FOOTER_HEIGHT = 64; // p-3 around a 20px name line, mt-1 and a 16px size/date line
const COL_DEBOUNCE_MS = 80;
const HYSTERESIS = 20; // px buffer at breakpoints to prevent bounce
const CONTENT_PADDING_X = 24; // Browse wraps the grid in p-6 (24px each side); cold-start width fallback only

// Module-scoped so they survive unmount: on a back-navigation remount they seed the exact
// previous layout, so getTotalSize() is correct on the first render and the router's scroll
// restoration isn't clamped by a briefly-too-short grid (wrong columnCount / row estimate).
let cachedGridWidth = 0;
let cachedGridOffsetTop = 0;

/**
 * Cards per row for a grid `width` wide (the window minus the 256px sidebar and the page padding): five in a 1440px
 * window (a 1136px grid), six in a 1920px one (1616px).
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

    // Hysteresis: resist switching down until we're clearly below breakpoint
    if (raw < prevCols) {
        const thresholds: Record<number, number> = { 6: 1500, 5: 1100, 4: 1024, 3: 768, 2: 640 };
        const threshold = thresholds[prevCols];

        if (threshold != null && width >= threshold - HYSTERESIS) return prevCols;
    }

    return raw;
}

interface DocumentGridProps {
    documents: Document[];
    fetchNextPage?: () => void;
    hasNextPage?: boolean;
    /** Open at the scroll position the router remembered; false when the list is a different one than that was kept for. */
    restoreScroll?: boolean;
    /** Cards (with a footer), Grid (square tiles) or Justified (tiles that keep their aspect ratio). */
    layout?: BrowseLayout;
    /** Set while the layout is being switched: where each picture was, so cards glide to their place in the new layout. */
    switchOrigins?: SwitchOrigins | undefined;
}

export function DocumentGrid({ documents, fetchNextPage, hasNextPage, restoreScroll = true, layout = 'cards', switchOrigins }: DocumentGridProps) {
    const scrollContainerRef = useScrollContainer();
    const gridRef = useRef<HTMLDivElement>(null);
    const isMobile = useIsMobile();
    const { recentlyCompletedDocumentIds, markPulseComplete } = useUpload();
    const [pulsingIds, setPulsingIds] = useState<Set<string>>(new Set());
    // Seed from the widest synchronous source available on a remount: the cached grid
    // width (exact, from a previous mount) or the persistent <main> minus its padding.
    const [gridWidth, setGridWidth] = useState(() => {
        if (typeof window === 'undefined') return 0;

        return Math.floor(cachedGridWidth || (scrollContainerRef.current ? scrollContainerRef.current.clientWidth - CONTENT_PADDING_X * 2 : window.innerWidth));
    });
    const [columnCount, setColumnCount] = useState(() => {
        if (typeof window === 'undefined') return 1;

        if (window.matchMedia('(pointer: coarse)').matches) return 1;

        return getColumnCount(gridWidth);
    });
    const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    // Memoize orderedIds once for all cards
    const orderedIds = useMemo(() => documents.map((d) => d.id), [documents]);

    // --- Pulse animation logic ---

    useEffect(() => {
        if (recentlyCompletedDocumentIds.length === 0) return;

        setPulsingIds((prev) => {
            const next = new Set(prev);

            for (const id of recentlyCompletedDocumentIds) {
                next.add(id);
            }

            return next;
        });

        for (const id of recentlyCompletedDocumentIds) {
            markPulseComplete(id);
        }
    }, [recentlyCompletedDocumentIds, markPulseComplete]);

    const handlePulseComplete = useCallback((id: string) => {
        setPulsingIds((prev) => {
            const next = new Set(prev);
            next.delete(id);

            return next;
        });
    }, []);

    // --- Responsive column count ---

    useEffect(() => {
        const el = gridRef.current;

        if (!el) return;

        const latestWidthRef = { current: 0 };

        const observer = new ResizeObserver((entries) => {
            const entry = entries[0];

            if (!entry) return;

            cachedGridWidth = entry.contentRect.width; // keep warm for the next remount
            latestWidthRef.current = entry.contentRect.width;

            if (debounceRef.current) clearTimeout(debounceRef.current);

            debounceRef.current = setTimeout(() => {
                debounceRef.current = null;
                const width = latestWidthRef.current;

                setGridWidth(Math.floor(width));
                setColumnCount((prev) => (isMobile ? 1 : getColumnCount(width, prev)));
            }, COL_DEBOUNCE_MS);
        });

        // Set initial from observed element (not window)
        const rect = el.getBoundingClientRect();
        cachedGridWidth = rect.width;
        cachedGridOffsetTop = el.offsetTop;
        setGridWidth(Math.floor(rect.width));
        setColumnCount(isMobile ? 1 : getColumnCount(rect.width));
        observer.observe(el);

        return () => {
            if (debounceRef.current) clearTimeout(debounceRef.current);

            observer.disconnect();
        };
    }, [isMobile]);

    // --- Virtualizer ---

    const isCards = layout === 'cards';
    const columns = layout === 'grid' ? tileColumns(gridWidth) : columnCount;
    const tileSide = tileSize(gridWidth, columns);
    const rowGap = isCards ? GAP : TILE_GAP;
    const pack = useMemo(() => (layout === 'justified' ? (docs: Document[]) => packJustifiedRows(docs, { width: gridWidth }) : undefined), [layout, gridWidth]);
    const rows = useMemo(() => buildGridRows(documents, { columns, pack }), [documents, columns, pack]);
    const rowCount = rows.length;

    // Widest synchronous width source, most precise first: the mounted grid, the cached width
    // from a previous mount, the persistent <main> minus padding, then the window.
    const resolveGridWidth = useCallback(() => {
        const grid = gridRef.current;

        if (grid?.clientWidth) return grid.clientWidth;

        if (cachedGridWidth) return cachedGridWidth;

        const main = scrollContainerRef.current;

        if (main?.clientWidth) return main.clientWidth - CONTENT_PADDING_X * 2;

        return typeof window !== 'undefined' ? window.innerWidth : 0;
    }, [scrollContainerRef]);

    const estimateCardRowHeight = useCallback(() => {
        const containerWidth = resolveGridWidth();

        if (!containerWidth) return 350;

        const colWidth = (containerWidth - (columnCount - 1) * GAP) / columnCount;

        // The 4:3 picture is as wide as the card inside its border, then the footer: the row pitch is card height + GAP.
        return (colWidth - 2 * CARD_BORDER) * 0.75 + CARD_FOOTER_HEIGHT + 2 * CARD_BORDER;
    }, [columnCount, resolveGridWidth]);

    const estimateRowHeight = useCallback(
        (index: number) => {
            if (layout === 'grid') return tileSide;

            const row = rows[index];

            if (layout === 'justified' && row?.height) return row.height;

            return estimateCardRowHeight();
        },
        [rows, layout, tileSide, estimateCardRowHeight],
    );

    // <main>'s remembered scroll position, so the virtualizer renders the correct rows immediately (before the router
    // restores scrollTop).
    const restoredOffset = useRestoredScroll(restoreScroll);

    const scrollMargin = gridRef.current?.offsetTop ?? cachedGridOffsetTop;

    const getItemKey = useCallback((index: number) => rows[index]?.key ?? index, [rows]);

    const virtualizer = useVirtualizer({
        count: rowCount,
        getScrollElement: () => scrollContainerRef.current,
        estimateSize: estimateRowHeight,
        getItemKey,
        overscan: 1,
        scrollMargin,
        gap: rowGap,
        initialOffset: restoredOffset,
        paddingEnd: 60,
    });

    // virtual-core only re-lays-out rows when count, scrollMargin or getItemKey change; a resize that keeps the
    // row keys but changes tile or card sizes needs a nudge.
    useEffect(() => {
        virtualizer.measure();
    }, [virtualizer, gridWidth, columns, layout]);

    // --- Infinite scroll trigger ---

    const virtualItems = virtualizer.getVirtualItems();
    const lastVirtualItemIndex = virtualItems[virtualItems.length - 1]?.index ?? -1;

    useFetchNearEnd({ lastRowIndex: lastVirtualItemIndex, rowCount, hasNextPage, fetchNextPage });

    return (
        <div ref={gridRef}>
            <div className="relative w-full" style={{ height: virtualizer.getTotalSize() }}>
                {virtualItems.map((virtualRow) => {
                    const row = rows[virtualRow.index];

                    if (!row) return null;

                    const style = { top: virtualRow.start - scrollMargin, height: virtualRow.size, gap: rowGap };

                    return (
                        <DocumentGridRow
                            key={virtualRow.key}
                            row={row}
                            layout={layout}
                            columns={columns}
                            tileSide={tileSide}
                            orderedIds={orderedIds}
                            pulsingIds={pulsingIds}
                            onPulseComplete={handlePulseComplete}
                            switchOrigins={switchOrigins}
                            style={style}
                        />
                    );
                })}
            </div>
        </div>
    );
}
