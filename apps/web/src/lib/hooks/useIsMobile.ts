import { useSyncExternalStore } from 'react';

const COARSE_POINTER = '(pointer: coarse)';

const listeners = new Set<() => void>();
let query: MediaQueryList | null = null;

function readQuery(): MediaQueryList | null {
    if (typeof window === 'undefined') return null;

    query ??= window.matchMedia(COARSE_POINTER);

    return query;
}

function notify() {
    listeners.forEach((listener) => listener());
}

/** One media query and one browser listener for every component that asks, however many tiles a page has. */
function subscribe(listener: () => void): () => void {
    const mq = readQuery();

    if (!mq) return () => undefined;

    if (listeners.size === 0) mq.addEventListener('change', notify);

    listeners.add(listener);

    return () => {
        listeners.delete(listener);

        if (listeners.size === 0) mq.removeEventListener('change', notify);
    };
}

const getSnapshot = () => readQuery()?.matches ?? false;
const getServerSnapshot = () => false;

/** Touch-first devices (phones, tablets) via (pointer: coarse). */
export function useIsMobile(): boolean {
    return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
