import { useEffect, useSyncExternalStore } from 'react';

// How many documents the page in view lists, for the status bar's "N of M selected". The page reports it; the bar reads it.
// A module store because the two sit far apart and no page should pass it through the shell.
let viewCount: number | null = null;
const listeners = new Set<() => void>();

function setViewCount(next: number | null): void {
    if (next === viewCount) return;

    viewCount = next;
    listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void): () => void {
    listeners.add(listener);

    return () => listeners.delete(listener);
}

/** The number of documents the page lists, or null on a page that reports none. */
export function useViewCount(): number | null {
    return useSyncExternalStore(subscribe, () => viewCount);
}

/** A page reports how many documents it lists. It is forgotten when the page goes. */
export function useReportViewCount(count: number): void {
    useEffect(() => {
        setViewCount(count);

        return () => setViewCount(null);
    }, [count]);
}
