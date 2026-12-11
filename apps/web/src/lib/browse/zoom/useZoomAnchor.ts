import type { CardsRow } from '../grid-rows';
import type { Virtualizer } from '@tanstack/react-virtual';
import { useLayoutEffect, useRef, type RefObject } from 'react';
import { anchoredScrollTop, takeAnchor, takeLanding } from './zoom-anchor';

interface ZoomAnchorOptions {
    /** Off (no zoom) means this hook does nothing: search, favourites and the touch pages scroll as they always did. */
    isZoomed: boolean;
    /** Changes when a zoom step changes the layout: columns, gap and look. Never the grid's width, so a resize is not a step. */
    stepKey: string;
    rows: CardsRow[];
    virtualizer: Virtualizer<HTMLElement, Element>;
    scrollerRef: RefObject<HTMLElement | null>;
}

/**
 * Lands a zoom step without a jump: after the commit in which the step's layout is drawn and before the paint, scrolls so the
 * document the step held still (see zoom-anchor) is where it was on screen. A change of layout nobody asked for, such as a
 * window resize or the router restoring a scroll position, has no record to land and is left alone. A pinch's landing scrolls to
 * the exact scroll its drawn layout was at.
 */
export function useZoomAnchor({ isZoomed, stepKey, rows, virtualizer, scrollerRef }: ZoomAnchorOptions): void {
    const previousKey = useRef<string | null>(null);

    useLayoutEffect(() => {
        if (!isZoomed) {
            previousKey.current = null;

            return;
        }

        const isFirst = previousKey.current === null;
        const hasChanged = previousKey.current !== stepKey;

        previousKey.current = stepKey;

        // A record left by a step taken while the grid was not drawn (the loading skeleton) belongs to nothing.
        if (isFirst) {
            takeAnchor();
            takeLanding();

            return;
        }

        if (!hasChanged) return;

        const scroller = scrollerRef.current;
        const landing = takeLanding();

        // A pinch's landing knows the exact scroll: its drawn layout is on screen there already.
        if (landing !== null) {
            if (scroller) scroller.scrollTop = landing;

            return;
        }

        const anchor = takeAnchor();

        if (!anchor || !scroller) return;

        const index = rows.findIndex((row) => row.documents.some((doc) => doc.id === anchor.id));
        const item = virtualizer.measurementsCache[index];

        if (!item) return;

        scroller.scrollTop = anchoredScrollTop(anchor, item.start, item.size);
    }, [isZoomed, stepKey, rows, virtualizer, scrollerRef]);
}
