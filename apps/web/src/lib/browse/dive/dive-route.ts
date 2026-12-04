import { toKindSearch, type BrowseKind, type BrowseSearch } from '@/lib/browse/browse-kinds';
import type { FolderWithChildren } from '@reverie/shared';

export type UpTarget = { folderId: string; search: BrowseSearch } | { folderId: null; search: BrowseSearch };

/**
 * Where up from a folder leads, with the filter kept: its parent folder; from a top-level folder the library (the
 * filter in `?kind=`, none for All, which is the dashboard); at the library there is no up.
 */
export function toUpTarget(section: FolderWithChildren | null, kind: BrowseKind): UpTarget | null {
    if (!section) return null;

    return { folderId: section.parent_id ?? null, search: toKindSearch(kind) };
}

/** What the history state of a folder entry says about how it was opened. */
export interface DiveFrom {
    kind: BrowseKind;
    /** The parent page's scroll position when the folder was opened; an entry from before it was recorded has none. */
    parentScroll?: number | undefined;
}

/**
 * Whether going up should walk the history back: the folder was opened by a dive from the page before it, with the
 * filter it still has. Then the parent comes back at its scroll position and history gets no longer.
 */
export function isDivedFrom(state: { diveFrom?: DiveFrom | undefined }, kind: BrowseKind): boolean {
    return state.diveFrom?.kind === kind;
}

interface EntryState {
    __TSR_index?: number | undefined;
    diveFrom?: DiveFrom | undefined;
}

/** A move to the entry just before this one, from an entry opened by a dive: the mouse's back button, a swipe, or up. */
export function isBackToDivePage(from: EntryState | undefined, to: EntryState | undefined): boolean {
    if (!from?.diveFrom || from.__TSR_index === undefined || to?.__TSR_index === undefined) return false;

    return to.__TSR_index === from.__TSR_index - 1;
}
