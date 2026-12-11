import type { GridLayout } from '@/lib/browse/browse-layout';
import { CONTENT_PADDING_X, useColumnCount } from '@/lib/browse/column-count';
import { gridNavLayout, NAV_SCROLL_PADDING_END, NAV_SCROLL_PADDING_START, revealRow } from '@/lib/browse/nav/layouts';
import { useNavList } from '@/lib/browse/nav/NavContext';
import { buildGridRows } from '@/lib/browse/grid-rows';
import type { SwitchOrigins } from '@/lib/browse/grid-switch';
import { packJustifiedRows, TILE_GAP, tileColumns, tileSize } from '@/lib/browse/justified-rows';
import { useOpenById } from '@/lib/browse/nav/useOpenById';
import { ZOOM_GRID_ATTRIBUTE } from '@/lib/browse/zoom/pinch/grid-attribute';
import type { Zoom } from '@/lib/browse/zoom/useZoom';
import { useZoomAnchor } from '@/lib/browse/zoom/useZoomAnchor';
import { cellWidthOf, GAP_BY_LOOK, rowHeightOf } from '@/lib/browse/zoom/zoom-steps';
import { useFetchNearEnd } from '@/lib/hooks/useFetchNearEnd';
import { usePreview } from '@/lib/browse/dive/preview-context';
import { useRestoredScroll } from '@/lib/hooks/useRestoredScroll';
import { useScrollContainer } from '@/lib/ScrollContainerContext';
import { useUpload } from '@/lib/upload';
import type { Document } from '@reverie/shared';
import { useVirtualizer } from '@tanstack/react-virtual';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { DocumentMenuHost } from './DocumentCard/DocumentMenuHost';
import { DocumentGridRow } from './DocumentGridRow';

// Module-scoped so it survives unmount: on a back-navigation remount it seeds the grid's offset, so the router's scroll
// restoration isn't clamped by a briefly too short grid.
let cachedGridOffsetTop = 0;

interface DocumentGridProps {
    documents: Document[];
    fetchNextPage?: () => void;
    hasNextPage?: boolean;
    /** Open at the scroll position the router remembered; false when the list is a different one than that was kept for. */
    restoreScroll?: boolean;
    /** Cards (with a footer), Grid (square tiles) or Justified (tiles that keep their aspect ratio). */
    layout?: GridLayout;
    /** Set while the layout is being switched: where each picture was, so cards glide to their place in the new layout. */
    switchOrigins?: SwitchOrigins | undefined;
    /** The folder page's zoom: columns, gap, card look, row heights and picture sizes. Without it every value is the fixed one. */
    zoom?: Zoom | undefined;
}

export function DocumentGrid({ documents, fetchNextPage, hasNextPage, restoreScroll = true, layout = 'cards', switchOrigins, zoom }: DocumentGridProps) {
    const scrollContainerRef = useScrollContainer();
    const isPreview = usePreview() !== null;
    const gridRef = useRef<HTMLDivElement>(null);
    const { recentlyCompletedDocumentIds, markPulseComplete } = useUpload();
    const [pulsingIds, setPulsingIds] = useState<Set<string>>(new Set());
    const { columns: columnCount, width: gridWidth } = useColumnCount(gridRef);

    // The latest ids in list order, for shift-click ranges. Cards get the getter, which never changes, so loading another
    // page of documents re-renders none of the cards already on screen.
    const documentsRef = useRef(documents);
    documentsRef.current = documents;
    const getOrderedIds = useCallback(() => documentsRef.current.map((d) => d.id), []);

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

    useLayoutEffect(() => {
        cachedGridOffsetTop = gridRef.current?.offsetTop ?? 0;
    }, []);

    // --- Virtualizer ---

    const isCards = layout === 'cards';
    const columns = zoom ? zoom.columns : layout === 'grid' ? tileColumns(gridWidth) : columnCount;
    const rowGap = zoom ? zoom.gap : isCards ? GAP_BY_LOOK.details : TILE_GAP;
    const tileSide = tileSize(gridWidth, columns, rowGap);
    const look = zoom?.card ?? 'details';
    const justifiedHeight = zoom?.justifiedHeight;
    const pack = useMemo(
        () =>
            layout === 'justified'
                ? (docs: Document[]) => packJustifiedRows(docs, { width: gridWidth, ...(justifiedHeight ? { targetHeight: justifiedHeight } : {}) })
                : undefined,
        [layout, gridWidth, justifiedHeight],
    );
    const rows = useMemo(() => buildGridRows(documents, { columns, pack }), [documents, columns, pack]);
    const rowCount = rows.length;

    // Widest synchronous width source, most precise first: the mounted grid, the measured (or
    // previous mount's) width, the persistent <main> minus padding, then the window.
    const resolveGridWidth = useCallback(() => {
        const grid = gridRef.current;

        if (grid?.clientWidth) return grid.clientWidth;

        if (gridWidth) return gridWidth;

        const main = scrollContainerRef.current;

        if (main?.clientWidth) return main.clientWidth - CONTENT_PADDING_X * 2;

        return typeof window !== 'undefined' ? window.innerWidth : 0;
    }, [scrollContainerRef, gridWidth]);

    const estimateCardRowHeight = useCallback(() => {
        const containerWidth = resolveGridWidth();

        if (!containerWidth) return 350;

        if (zoom) return zoom.rowHeight(containerWidth);

        return rowHeightOf(containerWidth, columnCount);
    }, [columnCount, resolveGridWidth, zoom]);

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
        scrollPaddingStart: NAV_SCROLL_PADDING_START,
        scrollPaddingEnd: NAV_SCROLL_PADDING_END,
    });

    const openById = useOpenById(documents);

    useNavList({
        getElement: () => gridRef.current,
        getLayout: () =>
            gridNavLayout({
                rows,
                measurements: virtualizer.measurementsCache,
                scrollMargin,
                width: gridRef.current?.clientWidth ?? gridWidth,
                columns,
                gap: rowGap,
                isCards,
                tileSide,
            }),
        reveal: (rowIndex) => revealRow(virtualizer, rowIndex),
        open: openById,
    });

    // virtual-core only re-lays-out rows when count, scrollMargin or getItemKey change; a resize that keeps the
    // row keys but changes tile or card sizes needs a nudge. A change of columns rebuilds `rows` (so getItemKey), which
    // re-lays-out by itself: nudging then would be a second commit for every zoom step.
    useEffect(() => {
        virtualizer.measure();
    }, [virtualizer, gridWidth, layout]);

    // A preview takes no zoom step's record: that belongs to the live page the gesture is over.
    useZoomAnchor({ isZoomed: zoom !== undefined && !isPreview, stepKey: `${columns}:${rowGap}:${look}`, rows, virtualizer, scrollerRef: scrollContainerRef });

    // --- Infinite scroll trigger ---

    const virtualItems = virtualizer.getVirtualItems();
    const lastVirtualItemIndex = virtualItems[virtualItems.length - 1]?.index ?? -1;

    useFetchNearEnd({ lastRowIndex: lastVirtualItemIndex, rowCount, hasNextPage, fetchNextPage });

    return (
        <DocumentMenuHost documents={documents}>
            {/* Marked for a pinch, which hides it while its drawn layouts stand in and waits for its new column count. */}
            <div ref={gridRef} {...{ [ZOOM_GRID_ATTRIBUTE]: '' }} data-zoom-columns={columns}>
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
                                look={look}
                                zoom={zoom}
                                cellWidth={cellWidthOf(gridWidth, columns)}
                                getOrderedIds={getOrderedIds}
                                pulsingIds={pulsingIds}
                                onPulseComplete={handlePulseComplete}
                                switchOrigins={switchOrigins}
                                style={style}
                            />
                        );
                    })}
                </div>
            </div>
        </DocumentMenuHost>
    );
}
