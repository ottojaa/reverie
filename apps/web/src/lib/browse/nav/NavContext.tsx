import { createContext, useContext, useEffect, useId, useRef, useSyncExternalStore } from 'react';
import type { NavLayout } from './geometry.js';
import { createNavStore, type NavStore } from './store.js';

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
}

export const NavContext = createContext<NavContextValue | null>(null);

const idleStore = createNavStore();

/** A list registers with the frame around it; outside a frame (search results, pickers) it does nothing. */
export function useNavList(spec: NavSpec): void {
    const nav = useContext(NavContext);
    const id = useId();
    const latest = useRef(spec);

    useEffect(() => {
        latest.current = spec;
    });

    useEffect(() => {
        if (!nav) return;

        return nav.register(id, {
            getElement: () => latest.current.getElement(),
            getLayout: () => latest.current.getLayout(),
            reveal: (rowIndex) => latest.current.reveal(rowIndex),
            open: (key) => latest.current.open(key),
        });
    }, [nav, id]);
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
