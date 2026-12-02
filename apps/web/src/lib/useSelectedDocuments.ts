import { documentsApi } from '@/lib/api/documents';
import { useAuth } from '@/lib/auth';
import { useSelection } from '@/lib/selection';
import type { Document } from '@reverie/shared';
import { useMatch } from '@tanstack/react-router';
import { useQueries, useQueryClient, type InfiniteData, type QueryClient } from '@tanstack/react-query';
import { useMemo, useState, useSyncExternalStore } from 'react';

export interface SelectedDocuments {
    /** What the details pane and status bar are about: the open document on the viewer route, else the selection. */
    ids: string[];
    source: 'viewer' | 'selection';
    /** The documents we have, in `ids` order. A document that is still loading or could not load is not in here. */
    documents: Document[];
    /** Some ids are not in any cache yet and are being fetched. */
    isLoading: boolean;
    /** Ids whose fetch failed (deleted, locked, no access). They are left out of `documents`. */
    missingIds: string[];
}

interface CacheVersionStore {
    subscribe: (listener: () => void) => () => void;
    getSnapshot: () => number;
}

function isDocumentKey(key: readonly unknown[]): boolean {
    return key[0] === 'document' || key[0] === 'documents';
}

/**
 * A counter that goes up whenever a document or document list in the Query cache changes. The cache is the one place
 * the pane reads, so a mutation, a refetch or a socket update in any page shows up here without being passed down.
 */
function createCacheVersionStore(queryClient: QueryClient): CacheVersionStore {
    let version = 0;

    return {
        subscribe(listener) {
            // Changes between the render and this subscription would otherwise be missed: bump once so React re-reads.
            version += 1;

            return queryClient.getQueryCache().subscribe((event) => {
                // 'added' fires while a page renders its own useQuery; telling React to re-render the pane at that moment
                // is a "setState while rendering another component". A new query has no data yet, and its first write
                // arrives as 'updated', so skipping 'added' loses nothing.
                if (event.type !== 'updated' && event.type !== 'removed') return;

                if (!isDocumentKey(event.query.queryKey)) return;

                version += 1;
                listener();
            });
        },
        getSnapshot: () => version,
    };
}

function toListItems(data: unknown): Document[] {
    if (!data) return [];

    const pages = (data as InfiniteData<{ items: Document[] }>).pages;

    if (Array.isArray(pages)) return pages.flatMap((page) => page.items ?? []);

    const items = (data as { items?: Document[] }).items;

    return Array.isArray(items) ? items : [];
}

interface Copy {
    document: Document;
    updatedAt: number;
}

/** The newest copy of each wanted document across every cached list, from one pass over the lists. */
function collectListCopies(queryClient: QueryClient, wanted: Set<string>): Map<string, Copy> {
    const copies = new Map<string, Copy>();

    for (const query of queryClient.getQueryCache().findAll({ queryKey: ['documents'] })) {
        for (const document of toListItems(query.state.data)) {
            if (!wanted.has(document.id)) continue;

            const known = copies.get(document.id);

            if (known && known.updatedAt >= query.state.dataUpdatedAt) continue;

            copies.set(document.id, { document, updatedAt: query.state.dataUpdatedAt });
        }
    }

    return copies;
}

/**
 * Per id, the newer of the per-document entry and the list copy wins. A mutation writes the per-document entry with
 * `setQueryData` (so its fresh value wins until a list refetch lands), while a list refetch can be the newer one when
 * the per-document entry sits inactive and stale: neither source can be trusted to be fresher by kind alone.
 */
function resolveFromCache(queryClient: QueryClient, ids: string[]): Map<string, Document> {
    const listCopies = collectListCopies(queryClient, new Set(ids));
    const resolved = new Map<string, Document>();

    for (const id of ids) {
        const single = queryClient.getQueryState<Document>(['document', id]);
        const listed = listCopies.get(id);
        const singleDocument = single?.data;

        if (singleDocument && (!listed || single.dataUpdatedAt >= listed.updatedAt)) {
            resolved.set(id, singleDocument);
            continue;
        }

        if (listed) resolved.set(id, listed.document);
    }

    return resolved;
}

function useSelectionSource(): { ids: string[]; source: SelectedDocuments['source'] } {
    const { selectedIds } = useSelection();
    const viewerId = useMatch({ from: '/document/$id', shouldThrow: false })?.params.id;
    const selectionKey = Array.from(selectedIds).join(',');

    return useMemo(() => {
        if (viewerId) return { ids: [viewerId], source: 'viewer' as const };

        return { ids: selectionKey === '' ? [] : selectionKey.split(','), source: 'selection' as const };
    }, [viewerId, selectionKey]);
}

/**
 * The documents the details pane and the status bar are about. The one place either reads the selection: the ids come
 * from the viewer route or the selection, the documents from the Query cache, and an id the cache does not hold yet is
 * fetched (only the missing ones, so selecting everything does not open a request per document).
 */
export function useSelectedDocuments(): SelectedDocuments {
    const queryClient = useQueryClient();
    const { isAuthenticated } = useAuth();
    const { ids, source } = useSelectionSource();
    const [store] = useState(() => createCacheVersionStore(queryClient));
    const version = useSyncExternalStore(store.subscribe, store.getSnapshot);
    const resolved = useMemo(() => resolveFromCache(queryClient, ids), [queryClient, ids, version]);
    const missing = useMemo(() => ids.filter((id) => !resolved.has(id)), [ids, resolved]);

    const failed = useQueries({
        queries: missing.map((id) => ({
            queryKey: ['document', id],
            queryFn: () => documentsApi.get(id),
            enabled: isAuthenticated,
            retry: false,
        })),
        // Structurally shared, so the list of failed ids only changes when it really does
        combine: (results) => missing.filter((_, index) => results[index]?.isError),
    });
    const documents = useMemo(() => ids.flatMap((id) => resolved.get(id) ?? []), [ids, resolved]);
    const isLoading = missing.length > failed.length;

    return useMemo(() => ({ ids, source, documents, isLoading, missingIds: failed }), [ids, source, documents, isLoading, failed]);
}
