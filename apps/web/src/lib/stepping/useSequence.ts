import { firstPageTotal, toInfiniteDocumentsQuery, type DocumentsResponse } from '@/lib/api/documents';
import { toInfiniteSearchQuery } from '@/lib/api/search';
import { useAuth } from '@/lib/auth';
import type { SearchResponse } from '@reverie/shared';
import { useInfiniteQuery, type InfiniteData } from '@tanstack/react-query';
import { useCallback, useMemo } from 'react';
import type { StepSource } from './sources.js';

export interface Sequence {
    /** The ids loaded so far, in the order the list shows them. */
    ids: string[];
    /** How many the list holds in all, as the server counts them (not how many are loaded). */
    total: number;
    /** False until the first page (or none, for a fixed list) is in. */
    ready: boolean;
    hasMore: boolean;
    /** Brings the next page in; answers the ids then loaded. */
    loadMore: () => Promise<string[]>;
}

// What the query hooks below are given for a kind of source that is not in use: disabled, so nothing is requested.
// Parameters no real list has (not a folder id, not a search anyone types), so their cache entries are never a list's own.
const IDLE_DOCUMENTS = toInfiniteDocumentsQuery({ folderId: 'stepping-idle', limit: 1 });
const IDLE_SEARCH = toInfiniteSearchQuery({ q: 'stepping-idle', folder_id: 'stepping-idle', limit: 1 });

// The page only reads what the list has already put in the cache. It must not refetch because it mounted or the window
// came back: a refetch would reorder the sequence under the open document.
const READ_ONLY = { refetchOnMount: false, refetchOnWindowFocus: false, refetchOnReconnect: false } as const;

function toDocumentIds(data: InfiniteData<DocumentsResponse> | undefined): string[] {
    return data?.pages.flatMap((page) => page.items.map((item) => item.id)) ?? [];
}

/** The document hits in the order the results show them; folder hits are left out, as they are not documents. */
function toSearchIds(data: InfiniteData<SearchResponse> | undefined): string[] {
    return data?.pages.flatMap((page) => page.results.flatMap((hit) => (hit.result_type === 'document' ? [hit.document_id] : []))) ?? [];
}

/**
 * The items of the list a document was opened from, in the list's order. It watches the list's own cache entry (the same
 * key as the list's query, built by the same function), so a page the list loaded is already here and a page loaded here
 * is there when the list comes back.
 */
export function useSequence(source: StepSource): Sequence {
    const { isAuthenticated } = useAuth();
    const documents = useInfiniteQuery({
        ...(source.kind === 'documents' ? toInfiniteDocumentsQuery(source.options) : IDLE_DOCUMENTS),
        enabled: isAuthenticated && source.kind === 'documents',
        ...READ_ONLY,
    });
    const search = useInfiniteQuery({
        ...(source.kind === 'search' ? toInfiniteSearchQuery(source.params) : IDLE_SEARCH),
        enabled: isAuthenticated && source.kind === 'search',
        ...READ_ONLY,
    });

    const documentIds = useMemo(() => toDocumentIds(documents.data), [documents.data]);
    const searchIds = useMemo(() => toSearchIds(search.data), [search.data]);
    const { fetchNextPage: fetchDocuments } = documents;
    const { fetchNextPage: fetchSearch } = search;
    const fixedIds = source.kind === 'ids' ? source.ids : null;
    // `cancelRefetch: false` joins a page fetch the list already has in flight; the default would cancel it and ask again.
    const loadMore = useCallback(async () => {
        if (source.kind === 'documents') return toDocumentIds((await fetchDocuments({ cancelRefetch: false })).data);

        if (source.kind === 'search') return toSearchIds((await fetchSearch({ cancelRefetch: false })).data);

        return fixedIds ?? [];
    }, [source.kind, fixedIds, fetchDocuments, fetchSearch]);

    if (source.kind === 'documents') {
        return { ids: documentIds, total: firstPageTotal(documents.data), ready: documents.data !== undefined, hasMore: documents.hasNextPage, loadMore };
    }

    if (source.kind === 'search') {
        return {
            ids: searchIds,
            total: search.data?.pages[0]?.document_total ?? 0,
            ready: search.data !== undefined,
            hasMore: search.hasNextPage,
            loadMore,
        };
    }

    return { ids: source.ids, total: source.ids.length, ready: true, hasMore: false, loadMore };
}
