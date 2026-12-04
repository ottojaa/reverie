import { createContext, useContext, useEffect, useId, useSyncExternalStore } from 'react';
import type { NavLayout } from './geometry.js';
import { createNavStore, type NavStore } from './store.js';
import { useLatest } from './useLatest.js';

/** What a list tells the page frame so the keyboard and the drag box can work on rows that are not on screen. */
export interface NavSpec {
    /** The element the layout's coordinates start from (its top left corner). */
    getElement: () => HTMLElement | null;
    /** Every row of every item, in the element's own coordinates, mounted or not. */
    getLayout: () => NavLayout;
    /** Scrolls so row `rowIndex` is on screen. */
    reveal: (rowIndex: number) => void;
    /** Opens the item (Enter). */
    open: (key: string) => void;
}

export interface NavContextValue {
    store: NavStore;
    register: (id: string, spec: NavSpec) => () => void;
    /**
     * Puts the keyboard's ring on the item `key`, and with `reveal` scrolls it into view. False (and nothing done) when no
     * list has laid the item out yet, so the caller can try again a frame later.
     */
    focus: (key: string, reveal: boolean) => boolean;
}

export const NavContext = createContext<NavContextValue | null>(null);

const idleStore = createNavStore();

/** A list registers with the frame around it; outside a frame (search results, pickers) it does nothing. */
export function useNavList(spec: NavSpec): void {
    const nav = useContext(NavContext);
    const id = useId();
    const latest = useLatest(spec);

    useEffect(() => {
        if (!nav) return;

        return nav.register(id, {
            getElement: () => latest.current.getElement(),
            getLayout: () => latest.current.getLayout(),
            reveal: (rowIndex) => latest.current.reveal(rowIndex),
            open: (key) => latest.current.open(key),
        });
    }, [nav, id, latest]);
}

/** The attributes an item spreads on its outer element: its key, and a flag while the keyboard's ring is on it. */
export function useNavItem(key: string, selected: boolean): Record<string, string | undefined> {
    const nav = useContext(NavContext);
    const store = nav?.store ?? idleStore;
    const ring = useSyncExternalStore(
        (listener) => store.subscribe(key, listener),
        () => store.isRing(key),
        () => false,
    );

    if (!nav) return {};

    return { 'data-nav-key': key, 'data-keyboard-focus': ring ? '' : undefined, 'data-selected': selected ? '' : undefined };
}
