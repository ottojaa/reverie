import { documentSummaryKey, infiniteDocumentsKey, toInfiniteDocumentsOptions } from '@/lib/api/documents';
import type { BrowseKind } from '@/lib/browse/browse-kinds';
import { FOLDER_PAGE_SIZE, toDocumentKind } from '@/lib/browse/folder-layout';
import { LATEST_MEDIA_DOCUMENTS, PHOTO_COVERS, RECENT_DOCUMENTS, VIDEO_COVERS } from '@/lib/browse/library-queries';
import { findFolder } from '@/lib/folders/tree';
import type { FolderWithChildren } from '@reverie/shared';
import type { QueryClient, QueryKey } from '@tanstack/react-query';
import type { DiveFrom, UpTarget } from './dive-route';
import type { PreviewTarget } from './previewHost';

/** Whether a query has its data in the cache (stale or not: the page asks again by itself, and shows what it has meanwhile). */
function isCached(queryClient: QueryClient, key: QueryKey): boolean {
    return queryClient.getQueryState(key)?.status === 'success';
}

function hasFolderPage(queryClient: QueryClient, folderId: string | null, kind: BrowseKind): boolean {
    const list = infiniteDocumentsKey(toInfiniteDocumentsOptions({ folderId, kind: toDocumentKind(kind), limit: FOLDER_PAGE_SIZE }));

    return isCached(queryClient, list) && isCached(queryClient, documentSummaryKey(folderId));
}

/** The dashboard's lists, its summary and the three queries its cards and latest media ask for. */
function hasDashboard(queryClient: QueryClient): boolean {
    const keys: QueryKey[] = [
        infiniteDocumentsKey(toInfiniteDocumentsOptions(RECENT_DOCUMENTS)),
        documentSummaryKey(null),
        ['documents', PHOTO_COVERS],
        ['documents', VIDEO_COVERS],
        ['documents', LATEST_MEDIA_DOCUMENTS],
    ];

    return keys.every((key) => isCached(queryClient, key));
}

/** The folder page of `folderId` (the library when null, under the filter) as a preview, if everything it draws is on hand. */
export function toFolderPreview(
    queryClient: QueryClient,
    tree: FolderWithChildren[] | undefined,
    folderId: string | null,
    kind: BrowseKind,
    scrollTop: number,
): PreviewTarget | null {
    const folder = findFolder(tree ?? [], folderId);

    // A locked folder has no cards to show, and a folder not in the tree is gone or not yet known.
    if (folderId !== null && (!folder || folder.locked)) return null;

    if (!hasFolderPage(queryClient, folderId, kind)) return null;

    return { kind: 'folder', sectionId: folderId, filter: kind, scrollTop };
}

/** The page going up from a folder leads to as a preview: the dashboard for the library without a filter, else a folder page. */
export function toUpPreview(
    queryClient: QueryClient,
    tree: FolderWithChildren[] | undefined,
    up: UpTarget,
    kind: BrowseKind,
    scrollTop: number,
): PreviewTarget | null {
    if (up.folderId === null && kind === 'all') return hasDashboard(queryClient) ? { kind: 'dashboard', scrollTop } : null;

    return toFolderPreview(queryClient, tree, up.folderId, kind, scrollTop);
}

/**
 * Where the parent was left, for a preview of it: the offset a dive in recorded in the history state; a folder opened
 * some other way goes up to the parent's top. An entry written before the offset was recorded has no known place for
 * the parent (the router will put it back), so no preview.
 */
export function toParentScroll(state: { diveFrom?: DiveFrom | undefined }, kind: BrowseKind): number | null {
    if (state.diveFrom?.kind !== kind) return 0;

    return state.diveFrom.parentScroll ?? null;
}
