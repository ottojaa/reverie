import type { DocumentKind } from '@reverie/shared';
import type { BrowseLayout, GridLayout } from './browse-layout';
import type { BrowseKind } from './browse-kinds';

/** The layouts a touch screen offers: it has no List, its Files page is always a table. */
export const TOUCH_LAYOUTS: readonly GridLayout[] = ['cards', 'grid', 'justified'];

/** The layouts the desktop folder page offers for a filter, in the order of the switch: Justified is for Photos only. */
export function layoutsFor(kind: BrowseKind): readonly BrowseLayout[] {
    return kind === 'image' ? ['cards', 'list', 'justified'] : ['cards', 'list'];
}

/**
 * The layout the folder page shows for the stored one: the stored layout when this filter offers it, otherwise Cards
 * (Justified off Photos, and Grid, which the desktop page has none of). Nothing is written back: a touch screen
 * that shares the stored value still has its own layout.
 */
export function shownLayout(stored: BrowseLayout, kind: BrowseKind): BrowseLayout {
    return layoutsFor(kind).includes(stored) ? stored : 'cards';
}

/** What a touch screen shows for the stored layout: List is the desktop page's, so it shows Cards. */
export function touchLayout(stored: BrowseLayout): GridLayout {
    return stored === 'list' ? 'cards' : stored;
}

/** The kind a filter asks the server for: All asks for no kind. */
export function toDocumentKind(kind: BrowseKind): DocumentKind | undefined {
    return kind === 'all' ? undefined : kind;
}

/**
 * Documents the folder page asks for at a time: the server's largest page, at every zoom step. A page size that followed
 * the step would shrink the loaded list when the pages are refetched after a step to a sparser zoom.
 */
export const FOLDER_PAGE_SIZE = 100;
