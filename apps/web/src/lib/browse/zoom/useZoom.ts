import { useScrollContainer } from '@/lib/ScrollContainerContext';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import type { ThumbnailSize } from '@reverie/shared';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useLocalStorage } from 'usehooks-ts';
import type { BrowseLayout } from '../browse-layout';
import { CONTENT_PADDING_X, getColumnCount } from '../column-count';
import { TILE_GAP } from '../justified-rows';
import { holdAnchor, holdLanding, readAnchor } from './zoom-anchor';
import {
    columnsAt,
    FEWEST_ZOOM_COLUMNS,
    gapOf,
    isZoomColumns,
    justifiedHeightOf,
    levelOf,
    lookOf,
    rowHeightOf,
    stepFrom,
    thumbnailFor,
    ZOOM_COLUMNS,
    type CardLook,
} from './zoom-steps';

export const ZOOM_STORAGE_KEY = 'reverie:browse-zoom:v1';

const RESIZE_DEBOUNCE_MS = 80;

export interface Zoom {
    /** Where the slider sits: 0 is furthest out (16 columns), levels - 1 furthest in (2 columns). */
    readonly level: number;
    readonly levels: number;
    /** Jump to a level, or one step in / out; clamped, remembered. `at` is the point on screen to hold still. */
    go(to: number | 'in' | 'out', at?: { x: number; y: number }): void;
    /** A pinch's landing: `columns` (a step), remembered, drawn at exactly `scrollTop` and with no step animation. */
    land(columns: number, scrollTop: number): void;
    readonly columns: number;
    /** Px between cards and between rows. */
    readonly gap: number;
    /** 'details' = today's card; 'name' = name-only footer; 'picture' = the square picture-only tile. */
    readonly card: CardLook;
    /** Cards row height in a grid this wide (the virtualiser's estimate). */
    rowHeight(gridWidth: number): number;
    /** Target row height for Justified. */
    readonly justifiedHeight: number;
    /** The picture size to ask for in a cell this wide. */
    thumbnail(cellWidth: number): ThumbnailSize;
}

/**
 * A stored pick (JSON): a column count that is a step, otherwise nothing, which means "by width". One column, a step
 * that has gone, opens at the fewest there are now.
 */
export function parseStoredZoom(stored: string): number | null {
    try {
        const value: unknown = JSON.parse(stored);

        if (value === 1) return FEWEST_ZOOM_COLUMNS;

        return isZoomColumns(value) ? value : null;
    } catch {
        return null;
    }
}

/**
 * The grid's width from the scroller and the by-width column count with its hysteresis. The first width is read at once:
 * in render when the scroller is there, and again before the first paint and when the observer attaches, for a page
 * loaded directly (the scroller mounts after this component's render). The observer's later changes are debounced.
 */
function useGridWidth(): { width: number; byWidth: number } {
    const scrollerRef = useScrollContainer();
    const [state, setState] = useState(() => {
        const scroller = scrollerRef.current;
        const width = Math.floor(scroller ? scroller.clientWidth - CONTENT_PADDING_X * 2 : window.innerWidth);

        return { width, byWidth: getColumnCount(width) };
    });

    const measure = useCallback(() => {
        const scroller = scrollerRef.current;

        if (!scroller) return;

        const width = Math.floor(scroller.clientWidth - CONTENT_PADDING_X * 2);

        setState((prev) => (prev.width === width ? prev : { width, byWidth: getColumnCount(width, prev.byWidth) }));
    }, [scrollerRef]);

    useLayoutEffect(measure, [measure]);

    useEffect(() => {
        const scroller = scrollerRef.current;

        if (!scroller) return;

        let timer: ReturnType<typeof setTimeout> | null = null;
        const observer = new ResizeObserver(() => {
            if (timer) clearTimeout(timer);

            timer = setTimeout(measure, RESIZE_DEBOUNCE_MS);
        });

        observer.observe(scroller);
        measure();

        return () => {
            if (timer) clearTimeout(timer);

            observer.disconnect();
        };
    }, [scrollerRef, measure]);

    return state;
}

/**
 * The folder page's zoom for the shown layout: Cards and Justified on a pointer device, otherwise undefined. The pick is
 * remembered on the device as a column count; until there is one the step is the by-width count (5 at 1440, 6 at 1920).
 */
export function useZoom(layout: BrowseLayout): Zoom | undefined {
    const scrollerRef = useScrollContainer();
    const isMobile = useIsMobile();
    const [stored, setStored] = useLocalStorage<number | null>(ZOOM_STORAGE_KEY, null, { deserializer: parseStoredZoom });
    const { width, byWidth } = useGridWidth();
    // A window narrow enough for one column by width still gets the fewest the zoom has.
    const columns = stored ?? Math.max(FEWEST_ZOOM_COLUMNS, byWidth);
    const columnsRef = useRef(columns);

    columnsRef.current = columns;

    const go = useCallback(
        (to: number | 'in' | 'out', at?: { x: number; y: number }) => {
            const from = columnsRef.current;
            const next = typeof to === 'number' ? columnsAt(to) : stepFrom(from, to);

            if (next === from) return;

            const scroller = scrollerRef.current;

            holdAnchor(scroller ? readAnchor(scroller, at) : null);
            setStored(next);
        },
        [scrollerRef, setStored],
    );

    const land = useCallback(
        (to: number, scrollTop: number) => {
            if (!isZoomColumns(to) || to === columnsRef.current) return;

            holdLanding(scrollTop);
            setStored(to);
        },
        [setStored],
    );

    const isJustified = layout === 'justified';
    const isOn = !isMobile && layout !== 'list';

    return useMemo(() => {
        if (!isOn) return undefined;

        return {
            level: levelOf(columns),
            levels: ZOOM_COLUMNS.length,
            go,
            land,
            columns,
            gap: isJustified ? TILE_GAP : gapOf(columns),
            card: isJustified ? 'picture' : lookOf(columns),
            rowHeight: (gridWidth: number) => rowHeightOf(gridWidth, columns),
            justifiedHeight: justifiedHeightOf(width, columns),
            thumbnail: (cellWidth: number) => thumbnailFor(cellWidth, window.devicePixelRatio || 1),
        };
    }, [isOn, isJustified, columns, width, go, land]);
}
