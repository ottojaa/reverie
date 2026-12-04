import { useDocumentSummary, useInfiniteDocuments } from '@/lib/api';
import { isFolderLockedError } from '@/lib/api/folder-locked';
import type { BrowseKind } from '@/lib/browse/browse-kinds';
import { FOLDER_PAGE_SIZE, shownLayout, toDocumentKind } from '@/lib/browse/folder-layout';
import { useBrowseLayout } from '@/lib/browse/useBrowseLayout';
import { useZoom } from '@/lib/browse/zoom/useZoom';
import { useDelayedFlag } from '@/lib/hooks/useDelayedFlag';
import { useCurrentSection, useSections } from '@/lib/sections';
import { useMemo } from 'react';
import { SKELETON_DELAY_MS } from './BrowseFrame';

/** The options of a folder's list of documents: the cache entry the page, its preview and the document page's stepping all read. */
export function toFolderListOptions(folderId: string | null, kind: BrowseKind) {
    return { folderId, kind: toDocumentKind(kind), limit: FOLDER_PAGE_SIZE };
}

/**
 * Everything the folder page draws from: its folder, its files, their summary, the layout and the zoom. Only data and
 * the state derived from it, no behaviour (no gestures, navigation or prompts), so the page and its preview under a
 * push both run it.
 */
export function useFolderPageData(sectionId: string | undefined, kind: BrowseKind, { isSummaryWatched = true } = {}) {
    const section = useCurrentSection(sectionId);
    const { data: tree } = useSections();
    const folderId = sectionId ?? null;
    const isLibrary = folderId === null;
    const [stored, setLayout] = useBrowseLayout();
    const layout = shownLayout(stored, kind);
    const { data, error, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteDocuments(toFolderListOptions(folderId, kind));
    const zoom = useZoom(layout);
    const isLocked = isFolderLockedError(error);
    const summary = useDocumentSummary(folderId, !isLocked, isSummaryWatched);
    // Memoized: a new array on every render (each selection click) would rebuild every row below.
    const documents = useMemo(() => data?.pages.flatMap((page) => page.items) ?? [], [data]);
    const showSkeleton = useDelayedFlag(isLoading, SKELETON_DELAY_MS);
    const subfolders = (isLibrary ? tree : section?.children) ?? [];
    const isEmpty = !isLoading && !error && documents.length === 0 && kind === 'all' && subfolders.length === 0;

    return {
        section,
        folderId,
        isLibrary,
        layout,
        setLayout,
        documents,
        error,
        isLoading,
        fetchNextPage,
        hasNextPage,
        isFetchingNextPage,
        zoom,
        isLocked,
        summary,
        showSkeleton,
        subfolders,
        isEmpty,
    };
}

export type FolderPageData = ReturnType<typeof useFolderPageData>;
