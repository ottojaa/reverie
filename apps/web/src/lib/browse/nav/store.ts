/**
 * Where the keyboard's focus ring is. It lives outside React state on purpose: each item subscribes to its own key, so moving
 * the ring re-renders the two items it leaves and lands on, not every item in a list of thousands.
 */
export interface NavFocus {
    /** The item the keyboard is on. Kept after a mouse press (the ring hides) so the next arrow key carries on from it. */
    key: string | null;
    /** Whether the ring is drawn: it appears on a key press and goes away on mouse use, like `:focus-visible`. */
    visible: boolean;
    /** The horizontal position up and down moves aim for, kept through short rows. */
    x: number | null;
}

export interface NavStore {
    get: () => NavFocus;
    isRing: (key: string) => boolean;
    subscribe: (key: string, listener: () => void) => () => void;
    show: (key: string, x: number | null) => void;
    hide: () => void;
}

export function createNavStore(): NavStore {
    let focus: NavFocus = { key: null, visible: false, x: null };
    const listeners = new Map<string, Set<() => void>>();

    const notify = (...keys: Array<string | null>) => {
        for (const key of new Set(keys)) {
            if (key === null) continue;

            listeners.get(key)?.forEach((listener) => listener());
        }
    };

    return {
        get: () => focus,
        isRing: (key) => focus.visible && focus.key === key,
        subscribe(key, listener) {
            const set = listeners.get(key) ?? new Set<() => void>();
            set.add(listener);
            listeners.set(key, set);

            return () => {
                set.delete(listener);

                if (set.size === 0) listeners.delete(key);
            };
        },
        show(key, x) {
            const previous = focus;
            focus = { key, visible: true, x };
            notify(previous.visible ? previous.key : null, key);
        },
        hide() {
            if (!focus.visible) return;

            const previous = focus.key;
            focus = { ...focus, visible: false, x: null };
            notify(previous);
        },
    };
}
