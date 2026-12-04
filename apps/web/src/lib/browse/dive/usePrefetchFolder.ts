import { documentsApi } from '@/lib/api';
import { documentSummaryKey, infiniteDocumentsKey, toInfiniteDocumentsOptions } from '@/lib/api/documents';
import type { BrowseKind } from '@/lib/browse/browse-kinds';
import { FOLDER_PAGE_SIZE, toDocumentKind } from '@/lib/browse/folder-layout';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

/** What was fetched a moment ago is not fetched again: moving the pointer along a row of tiles is not a burst of requests. */
const FRESH_MS = 30_000;

/**
 * Fetches a folder's first page of documents and its summary ahead of opening it, under the keys the folder page
 * itself reads, so the page it opens has its cards. Resolves when both are in (it never rejects).
 */
export function usePrefetchFolder(): (folderId: string, kind: BrowseKind) => Promise<unknown> {
    const queryClient = useQueryClient();

    return useCallback(
        (folderId, kind) => {
            const options = toInfiniteDocumentsOptions({ folderId, kind: toDocumentKind(kind), limit: FOLDER_PAGE_SIZE });

            return Promise.all([
                queryClient.prefetchInfiniteQuery({
                    queryKey: infiniteDocumentsKey(options),
                    queryFn: ({ pageParam }) => documentsApi.list({ ...options, offset: pageParam as number }),
                    initialPageParam: 0,
                    staleTime: FRESH_MS,
                }),
                queryClient.prefetchQuery({ queryKey: documentSummaryKey(folderId), queryFn: () => documentsApi.summary(folderId), staleTime: FRESH_MS }),
            ]);
        },
        [queryClient],
    );
}
