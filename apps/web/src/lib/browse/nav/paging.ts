import type { Document } from '@reverie/shared';

/** How the keyboard asks a page for more documents than are loaded. */
export interface DocumentPaging {
    /** Whether a page is left, as of the render this object was made in (read it from the latest one). */
    hasMore: () => boolean;
    /** Loads one more page; resolves with every document loaded so far and whether another page is left. */
    loadMore: () => Promise<{ documents: Document[]; hasMore: boolean }>;
}

interface PagedQuery {
    hasNextPage: boolean | undefined;
    fetchNextPage: (options?: { cancelRefetch?: boolean }) => Promise<{
        hasNextPage: boolean;
        data?: { pages: Array<{ items: Document[] }> } | undefined;
    }>;
}

/** Wraps an infinite documents query for `BrowseFrame`. */
export function toDocumentPaging(query: PagedQuery): DocumentPaging {
    return {
        hasMore: () => query.hasNextPage === true,
        async loadMore() {
            // `cancelRefetch: false` so a page the scroll already asked for is joined, not restarted.
            const result = await query.fetchNextPage({ cancelRefetch: false });

            return { documents: result.data?.pages.flatMap((page) => page.items) ?? [], hasMore: result.hasNextPage };
        },
    };
}
