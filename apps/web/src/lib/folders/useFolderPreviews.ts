import { foldersApi } from '@/lib/api/folders';
import { useAuth } from '@/lib/auth';
import { useScrollContainer } from '@/lib/ScrollContainerContext';
import { FOLDER_PREVIEWS_MAX_IDS, type FolderPreviewPicture } from '@reverie/shared';
import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';

/** How far beyond the visible area a tile is already asked about, so its pictures are there by the time it scrolls in. */
const LOOKAHEAD_PX = 200;

/** The pictures of each folder asked about; a folder not in the map has not been answered yet. */
export type FolderPreviews = ReadonlyMap<string, readonly FolderPreviewPicture[]>;

type PreviewResult = UseQueryResult<Record<string, FolderPreviewPicture[]>>;

/**
 * Under `['documents']` on purpose: a move, delete, upload, trash or privacy change invalidates every query under it, so
 * a tile that became private never keeps showing its pictures.
 */
export function folderPreviewsKey(ids: readonly string[]) {
    return ['documents', 'folder-previews', [...ids].sort()] as const;
}

/** Splits ids into requests of at most the most one request may carry. */
export function toBatches(ids: readonly string[]): string[][] {
    const batches: string[][] = [];

    for (let start = 0; start < ids.length; start += FOLDER_PREVIEWS_MAX_IDS) batches.push(ids.slice(start, start + FOLDER_PREVIEWS_MAX_IDS));

    return batches;
}

/** Each batch's answers merged; a batch that failed answers its folders with no pictures, so their tiles show the folder icon. */
export function toPreviews(batches: readonly string[][], results: readonly PreviewResult[]): FolderPreviews {
    const previews = new Map<string, readonly FolderPreviewPicture[]>();

    batches.forEach((ids, index) => {
        const result = results[index];

        if (result?.data) {
            for (const [id, pictures] of Object.entries(result.data)) previews.set(id, pictures);

            return;
        }

        if (result?.isError) ids.forEach((id) => previews.set(id, []));
    });

    return previews;
}

export interface FolderPreviewsState {
    previews: FolderPreviews;
    /** Starts asking about a folder once its tile is near the visible area; returns the way to stop watching it. */
    watch: (element: Element, folderId: string) => () => void;
}

/**
 * Feeds a page's folder tiles. Tiles that come near the visible area are collected for one animation frame and asked
 * about in one request, so the first paint is one request however many tiles it holds, and scrolling in more tiles asks
 * only about the new ones. A tile that is off screen is never asked about, and an id is asked about once for as long as
 * the page lives: a page is one folder's, so it starts over with its folder.
 */
export function useFolderPreviews(): FolderPreviewsState {
    const { isAuthenticated } = useAuth();
    const scrollContainerRef = useScrollContainer();
    const [batches, setBatches] = useState<string[][]>([]);
    // Ids already in a batch, and the ids seen since the last frame.
    const asked = useRef(new Set<string>());
    const pending = useRef(new Set<string>());
    const frame = useRef<number | undefined>(undefined);
    const observer = useRef<IntersectionObserver | undefined>(undefined);
    const idOf = useRef(new Map<Element, string>());

    useEffect(() => () => cancelAnimationFrame(frame.current ?? 0), []);

    const flush = useCallback(() => {
        frame.current = undefined;

        const fresh = Array.from(pending.current).filter((id) => !asked.current.has(id));

        pending.current.clear();

        if (fresh.length === 0) return;

        fresh.forEach((id) => asked.current.add(id));
        setBatches((previous) => [...previous, ...toBatches(fresh)]);
    }, []);

    const handleIntersect = useCallback(
        (entries: IntersectionObserverEntry[]) => {
            for (const entry of entries) {
                const id = idOf.current.get(entry.target);

                if (entry.isIntersecting && id && !asked.current.has(id)) pending.current.add(id);
            }

            if (pending.current.size > 0 && frame.current === undefined) frame.current = requestAnimationFrame(flush);
        },
        [flush],
    );

    const watch = useCallback(
        (element: Element, folderId: string) => {
            observer.current ??= new IntersectionObserver(handleIntersect, { root: scrollContainerRef.current, rootMargin: `${LOOKAHEAD_PX}px 0px` });
            idOf.current.set(element, folderId);
            observer.current.observe(element);

            return () => {
                idOf.current.delete(element);
                observer.current?.unobserve(element);
            };
        },
        [handleIntersect, scrollContainerRef],
    );

    const combine = useCallback((results: PreviewResult[]) => toPreviews(batches, results), [batches]);
    const previews = useQueries({
        queries: batches.map((ids) => ({
            queryKey: folderPreviewsKey(ids),
            queryFn: () => foldersApi.getPreviews(ids),
            enabled: isAuthenticated,
        })),
        combine,
    });

    return { previews, watch };
}
