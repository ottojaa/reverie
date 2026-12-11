import { useFavouriteKeys } from '@/lib/api/favourites';
import { useScrollContainer } from '@/lib/ScrollContainerContext';
import { useSelectionOptional } from '@/lib/selection';
import type { Document } from '@reverie/shared';
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import type { Zoom } from '../useZoom';
import { ZOOM_COLUMNS } from '../zoom-steps';
import { ZOOM_GRID_ATTRIBUTE } from './grid-attribute';
import type { CardState } from './pinch-cards';
import { createPinchEngine, type PinchPage } from './pinch-engine';
import { toPinchPx } from './pinch-math';
import { readPinchSettings } from './pinch-settings';
import { toWarmJobs } from './pinch-warm';

type PinchMode = 'zoom' | 'off';

interface PinchOptions {
    /** The files' section: a pinch or Cmd + scroll over it is the page's. */
    sectionRef: RefObject<HTMLElement | null>;
    /** 'zoom' zooms the grid with the fingers (Cards); 'off' swallows the gesture so it does nothing (Justified); null leaves wheel events alone. */
    mode: PinchMode | null;
    zoom: Zoom | undefined;
    documents: readonly Document[];
}

type CardsSnapshot = Omit<CardState, 'hoverId'>;

/**
 * When the last pinch event outside the files came (event time). A pinch that began elsewhere (one that dove into a
 * folder, say) is not the files' until the fingers rest: its page may still be moving, and it was not aimed at them.
 * Module-wide, as a dive mounts another folder's files mid-gesture.
 */
let foreignPinchAt = Number.NEGATIVE_INFINITY;

/** Whether this pinch event continues a gesture that began outside the files; notes it when it does. */
function isForeignPinch(event: WheelEvent, isOver: boolean, isActive: boolean): boolean {
    if (isActive || toPinchPx(event) === null) return false;

    const isForeign = !isOver || event.timeStamp - foreignPinchAt < readPinchSettings().idleMs;

    if (isForeign) foreignPinchAt = event.timeStamp;

    return isForeign;
}

/** How long the page stays still before the cards a pinch would draw are drawn ahead. */
const WARM_AFTER_MS = 200;

/**
 * Draws ahead, in the browser's idle time, the cards a pinch starting now would draw, so the first event of a pinch
 * places markup instead of rendering ~300 cards. Starts again whenever `schedule` is called; returns a stop.
 */
function createWarmer(getPage: () => PinchPage | null, isBusy: () => boolean): { schedule(): void; stop(): void } {
    let timer: number | undefined;
    let idle: number | undefined;

    const stop = () => {
        window.clearTimeout(timer);

        if (idle !== undefined) window.cancelIdleCallback(idle);

        idle = undefined;
    };

    const run = (jobs: Array<() => void>) => {
        idle = window.requestIdleCallback((deadline) => {
            idle = undefined;

            if (isBusy()) return;

            while (jobs.length > 0 && deadline.timeRemaining() > 2) jobs.shift()?.();

            if (jobs.length > 0) run(jobs);
        });
    };

    return {
        schedule() {
            stop();
            timer = window.setTimeout(() => {
                const page = getPage();

                if (page && !isBusy()) run(toWarmJobs(page));
            }, WARM_AFTER_MS);
        },
        stop,
    };
}

const NO_CARDS: CardsSnapshot = { isSelected: () => false, favourites: { keys: new Set(), isLoaded: false } };

/**
 * Keeps the selection and the stars where a pinch can read them when it begins, without the files re-rendering on
 * every selection change: this renders nothing, and only it re-renders.
 */
export function PinchCardsBridge({ into }: { into: RefObject<CardsSnapshot> }) {
    const selection = useSelectionOptional();
    const favourites = useFavouriteKeys();

    useLayoutEffect(() => {
        const selected = selection?.selectedIds;

        into.current = { isSelected: (id) => selected?.has(id) ?? false, favourites };
    }, [into, selection?.selectedIds, favourites]);

    return null;
}

/**
 * A pinch or Cmd + scroll over the folder's files: in Cards it zooms the grid with the fingers and settles on a stop
 * (see pinch-engine); in Justified it does nothing. Returns the ref `PinchCardsBridge` fills.
 */
export function usePinchZoom({ sectionRef, mode, zoom, documents }: PinchOptions): RefObject<CardsSnapshot> {
    const scrollerRef = useScrollContainer();
    const cardsRef = useRef<CardsSnapshot>(NO_CARDS);
    const latest = useRef({ zoom, documents });
    const warmerRef = useRef<{ schedule(): void } | null>(null);

    useLayoutEffect(() => {
        latest.current = { zoom, documents };
    }, [zoom, documents]);

    useEffect(() => {
        if (mode === null) return;

        const getPage = (): PinchPage | null => {
            const { zoom: current, documents: docs } = latest.current;
            const scroller = scrollerRef.current;
            const grid = sectionRef.current?.querySelector<HTMLElement>(`[${ZOOM_GRID_ATTRIBUTE}]`);

            if (!current || !scroller || !grid) return null;

            return {
                scroller,
                grid,
                documents: docs,
                columns: current.columns,
                cards: cardsRef.current,
                land: (columns, scrollTop) => current.land(columns, scrollTop),
                step: (columns, at) => current.go(ZOOM_COLUMNS.indexOf(columns), at),
            };
        };

        const engine = createPinchEngine(getPage);

        // On the window, first: once a pinch is under way its events are its own wherever the pointer is, and no other
        // gesture (a dive over the subfolders) sees them.
        const onWheel = (event: WheelEvent) => {
            const isOver = event.target instanceof Node && sectionRef.current?.contains(event.target) === true;

            if (isForeignPinch(event, isOver, engine.isActive()) || (!isOver && !engine.isActive())) return;

            if (mode === 'off') {
                if (toPinchPx(event) === null) return;
            } else if (!engine.wheel(event)) {
                return;
            }

            event.preventDefault();
            event.stopPropagation();
        };

        const warmer = createWarmer(getPage, () => engine.isActive());

        const onResize = () => {
            engine.reset();
            warmer.schedule();
        };

        const scroller = scrollerRef.current;
        const onScroll = () => warmer.schedule();

        window.addEventListener('wheel', onWheel, { capture: true, passive: false });
        window.addEventListener('resize', onResize);

        if (mode === 'zoom') {
            scroller?.addEventListener('scroll', onScroll, { passive: true });
            warmerRef.current = warmer;
            warmer.schedule();
        }

        return () => {
            window.removeEventListener('wheel', onWheel, { capture: true });
            window.removeEventListener('resize', onResize);
            scroller?.removeEventListener('scroll', onScroll);
            warmer.stop();
            warmerRef.current = null;
            engine.reset();
        };
    }, [mode, scrollerRef, sectionRef]);

    // New documents or another stop draw other cards: draw them ahead again.
    useEffect(() => {
        warmerRef.current?.schedule();
    }, [documents, zoom?.columns]);

    return cardsRef;
}
