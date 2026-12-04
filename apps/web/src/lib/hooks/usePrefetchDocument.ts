import { documentsApi } from '@/lib/api/documents';
import { buildFileUrl } from '@/lib/commonhelpers';
import { documentKindOf, type Document } from '@reverie/shared';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';

/** Starts loading an image's full-size file, so it is in the browser's cache when the page shows it. Other kinds are left alone. */
export function preloadPicture(document: Pick<Document, 'mime_type' | 'file_url'>): void {
    if (documentKindOf(document.mime_type ?? '') !== 'image' || !document.file_url) return;

    const url = buildFileUrl(document.file_url);

    if (url) new Image().src = url;
}

/** Hover handler that warms what opening a document needs: its detail query and, for an image, the full-size file. */
export function usePrefetchDocument(document: Document): () => void {
    const queryClient = useQueryClient();

    return useCallback(() => {
        queryClient.prefetchQuery({ queryKey: ['document', document.id], queryFn: () => documentsApi.get(document.id) });
        preloadPicture({ mime_type: document.mime_type, file_url: document.file_url });
    }, [queryClient, document.id, document.mime_type, document.file_url]);
}

/** Makes sure the document's detail is in the cache (fetching it only when it is not) and warms its picture. Answers the document. */
export async function ensureDocument(queryClient: QueryClient, id: string): Promise<Document> {
    const document = await queryClient.ensureQueryData({ queryKey: ['document', id], queryFn: () => documentsApi.get(id) });

    preloadPicture(document);

    return document;
}
