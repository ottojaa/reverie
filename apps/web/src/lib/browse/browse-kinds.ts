import type { DocumentKind } from '@reverie/shared';

const KINDS: readonly DocumentKind[] = ['image', 'video', 'file'];

/** What the folder page can be filtered to: one kind, or `all`. */
export type BrowseKind = DocumentKind | 'all';

export function isBrowseKind(value: unknown): value is DocumentKind {
    return KINDS.some((kind) => kind === value);
}

/**
 * The search of the Browse routes. In a folder, `kind` is the page's filter (none and `all` both show everything). In
 * the library, `kind` opens the folder page for the whole library (`all` is its All; none is the dashboard). A touch
 * screen opens that kind's own view for a kind, and the dashboard for none or `all`.
 */
export interface BrowseSearch {
    kind?: BrowseKind | undefined;
}

/**
 * The router merges its parent's raw search under what a route validates, so a bad `kind` that was merely left out
 * would come back through; it has to be set to undefined to be gone.
 */
export function parseBrowseSearch(search: Record<string, unknown>): BrowseSearch {
    return { kind: isBrowseKind(search.kind) || search.kind === 'all' ? search.kind : undefined };
}

/** The filter a folder page shows for its search: no `kind` is All. */
export function toBrowseKind(kind: BrowseKind | undefined): BrowseKind {
    return kind ?? 'all';
}

/**
 * The search that sets a filter, and the one a link to a folder carries to keep the page's filter. In a folder All is no
 * `kind` at all (the page's address stays what it always was); the library's page needs `all`, since a library with no
 * `kind` is the dashboard.
 */
export function toKindSearch(kind: BrowseKind, isLibrary = false): BrowseSearch {
    if (kind === 'all' && !isLibrary) return {};

    return { kind };
}

const NOUNS: Record<DocumentKind, [one: string, many: string]> = {
    image: ['photo', 'photos'],
    video: ['video', 'videos'],
    file: ['file', 'files'],
};

const TITLES: Record<BrowseKind, string> = { all: 'All', image: 'Photos', video: 'Videos', file: 'Files' };

export function kindTitle(kind: BrowseKind): string {
    return TITLES[kind];
}

/** The heading over a folder page's own files: the kind's name, or Files while everything is shown. */
export function filesHeading(kind: BrowseKind): string {
    return kind === 'all' ? 'Files' : TITLES[kind];
}

/** What the kind view's subtitle says: the kind's server total and where it is counted ("38 photos · My Files"). */
export function kindSubtitle(kind: DocumentKind, total: number, scopeName: string): string {
    const [one, many] = NOUNS[kind];

    return `${total} ${total === 1 ? one : many} · ${scopeName}`;
}

/** What an empty kind view says, in a library or folder that has no documents of its kind. */
export function emptyKindMessage(kind: DocumentKind, isFolderView: boolean): string {
    const noun = NOUNS[kind][1];

    return isFolderView ? `No ${noun} in this folder yet` : `No ${noun} yet`;
}
