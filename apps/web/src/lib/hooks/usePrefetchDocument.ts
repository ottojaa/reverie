import { documentsApi } from '@/lib/api/documents';
import { buildFileUrl } from '@/lib/commonhelpers';
import { documentKindOf, type Document } from '@reverie/shared';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useCallback, useMemo } from 'react';

/** Starts loading an image's full-size file, so it is in the browser's cache when the page shows it. Other kinds are left alone. */
export function preloadPicture(document: Pick<Document, 'mime_type' | 'file_url'>): void {
    if (documentKindOf(document.mime_type ?? '') !== 'image' || !document.file_url) return;

    const url = buildFileUrl(document.file_url);

    if (url) new Image().src = url;
}

// The document route has no loader, so preloading it only fetches its code, and every document shares that code: once is enough.
let isRoutePreloaded = false;

export interface DocumentWarmers {
    /** Warms what opening the document needs: its detail query, for an image the full-size file, and the page's code. */
    warm: () => void;
    /** Warms the page's code only (focus and touch: the pointer is not necessarily going to open it). */
    preloadRoute: () => void;
}

/** What a link to a document does on hover, focus and touch, so the page opens quickly when it is clicked. */
export function usePrefetchDocument(document: Document): DocumentWarmers {
    const queryClient = useQueryClient();
    const router = useRouter();
    const { id, mime_type, file_url } = document;

    const preloadRoute = useCallback(() => {
        if (isRoutePreloaded) return;

        isRoutePreloaded = true;
        // The router catches and logs a failed preload itself, so there is no rejection to reset the flag on; a failed chunk still loads when the page is opened.
        void router.preloadRoute({ to: '/document/$id', params: { id } });
    }, [router, id]);

    const warm = useCallback(() => {
        preloadRoute();
        queryClient.prefetchQuery({ queryKey: ['document', id], queryFn: () => documentsApi.get(id) });
        preloadPicture({ mime_type, file_url });
    }, [preloadRoute, queryClient, id, mime_type, file_url]);

    return useMemo(() => ({ warm, preloadRoute }), [warm, preloadRoute]);
}

/** Makes sure the document's detail is in the cache (fetching it only when it is not) and warms its picture. Answers the document. */
export async function ensureDocument(queryClient: QueryClient, id: string): Promise<Document> {
    const document = await queryClient.ensureQueryData({ queryKey: ['document', id], queryFn: () => documentsApi.get(id) });

    preloadPicture(document);

    return document;
}
