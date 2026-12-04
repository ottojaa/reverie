import type { InfiniteDocumentsOptions } from '@/lib/api/documents';
import type { InfiniteSearchParams } from '@/lib/api/search';

/**
 * The list a document was opened from, as plain data. It is kept in the history entry of the document page, so it survives a
 * reload, and it says how to find that list's items again rather than holding them: a paged list is read back from the query
 * cache entry the list itself fills.
 */
export type StepSource =
    /** A folder or library list, paged, under the same options the list asked for. */
    | { kind: 'documents'; options: InfiniteDocumentsOptions }
    /** A search, paged; only its document hits count (folder hits are not documents). */
    | { kind: 'search'; params: InfiniteSearchParams }
    /** A short list that is fixed when the document is opened (Favourites, the latest-media tiles, search-harder results). */
    | { kind: 'ids'; ids: string[] };

/** What the document page asks for while it has no list behind it. */
export const NO_SOURCE: StepSource = { kind: 'ids', ids: [] };

/** Identifies a source: two lists with the same key show the same items in the same order. */
export function sourceKey(source: StepSource): string {
    return JSON.stringify(source);
}

/** What the document page remembers about the list it was opened from; the history state's `stepFrom`. */
export interface StepFrom {
    source: StepSource;
    /** The router's key of the list's history entry: Back lands on it, and the list takes the return from it. */
    entry: string;
    /** The document shown now (the one opened, then each one stepped to). */
    opened: string;
}
