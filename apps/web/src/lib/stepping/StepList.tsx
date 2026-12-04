import { usePreview } from '@/lib/browse/dive/preview-context';
import { NavContext } from '@/lib/browse/nav/NavContext';
import { useRouter } from '@tanstack/react-router';
import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from 'react';
import { takeShown } from './memory.js';
import { sourceKey, type StepSource } from './sources.js';

interface StepListValue {
    source: StepSource;
    /** `sourceKey(source)`. */
    list: string;
}

const StepListContext = createContext<StepListValue | null>(null);

/** The list a document is being opened from, if the click happens inside a `StepList`. */
export function useStepListContext(): StepListValue | null {
    return useContext(StepListContext);
}

/** How many animation frames a returning list is given to lay the item out before it gives up. */
const MAX_FRAMES = 60;
/** The router tells when it has put the scroll back; if it never does (the list mounted after), go on after this long. */
const RENDER_WAIT_MS = 400;

interface StepListProps {
    /** The items of the list in the order it shows them, as the document page will step through them. */
    source: StepSource;
    /**
     * For a list the keyboard's ring does not cover: shows the item last seen on the way back (scrolling to it when `moved`, which
     * is when one or more steps were taken). Answers false while the item is not on the page yet; it is then tried again next frame.
     */
    onReturn?: (documentId: string, moved: boolean) => boolean | void;
    children: ReactNode;
}

/**
 * Marks a list a document can be stepped through: a document opened from inside it knows the list, and when the document page
 * is left for this list again the item last shown there gets the keyboard's ring (and is scrolled to if the page stepped).
 * Draws nothing of its own.
 */
export function StepList({ source, onReturn, children }: StepListProps) {
    const list = sourceKey(source);
    // The key stands for the source: a list builds fresh option objects every render, and every item reads this context.
    const value = useMemo(() => ({ source, list }), [list]);

    // A dive's preview is a picture of the page: the memory the document page left is for the live page that follows, not for it.
    useReturnToShown(list, onReturn, usePreview() === null);

    return <StepListContext.Provider value={value}>{children}</StepListContext.Provider>;
}

/** On mount, takes what the document page left for this list (once) and puts the ring, scroll or focus on the item. */
function useReturnToShown(list: string, onReturn: StepListProps['onReturn'], isLive: boolean) {
    const router = useRouter();
    const nav = useContext(NavContext);
    const latest = useRef({ nav, onReturn });
    latest.current = { nav, onReturn };
    // Taken once per list this mount shows: an effect that runs twice (StrictMode) finds the same answer, not an empty memory,
    // and a source that changes under the mounted page (a filter, a new query) takes nothing, so it never replays an old return.
    const taken = useRef<{ list: string; shown: ReturnType<typeof takeShown> } | undefined>(undefined);

    useEffect(() => {
        if (!isLive) return;

        const entry = router.state.location.state.__TSR_key;

        if (taken.current?.list !== list) taken.current = { list, shown: entry === undefined ? null : takeShown(entry, list) };

        const { shown } = taken.current;

        // A plain open and back leaves the list as it was: no ring and the scroll the router restores.
        if (!shown?.id || !(shown.moved || shown.viaEsc)) return;

        const { id, moved } = shown;
        let cancelled = false;
        let started = false;
        let frames = 0;

        const attempt = () => {
            if (cancelled) return;

            const { nav: navigation, onReturn: custom } = latest.current;
            const done = custom ? custom(id, moved) : navigation?.focus(id, moved);

            if (done === false && frames++ < MAX_FRAMES) requestAnimationFrame(attempt);
        };

        // After the router's own pass: it puts the scroll back once it has rendered, and that must not undo this.
        const start = () => {
            if (started) return;

            started = true;
            unsubscribe();
            clearTimeout(timer);
            requestAnimationFrame(attempt);
        };

        const unsubscribe = router.subscribe('onRendered', start);
        const timer = setTimeout(start, RENDER_WAIT_MS);

        return () => {
            cancelled = true;
            unsubscribe();
            clearTimeout(timer);
        };
    }, [router, list, isLive]);
}
