import type { DocumentKind } from '@reverie/shared';

/** How a grid draws its documents: small square tiles with the name under them, cards with a footer, image-only tiles, or image-only rows. */
export type BrowseLayout = 'named' | 'cards' | 'grid' | 'justified';

export const BROWSE_LAYOUTS: ReadonlyArray<{ layout: BrowseLayout; label: string }> = [
    { layout: 'named', label: 'Names' },
    { layout: 'cards', label: 'Cards' },
    { layout: 'grid', label: 'Grid' },
    { layout: 'justified', label: 'Justified' },
];

/** v2: the key moved when the default changed, so a layout picked under the old Cards default does not hide the new one; a layout picked from now on is kept. */
export const BROWSE_LAYOUT_STORAGE_KEY = 'reverie:browse-layout:v2';

/** Small tiles with the name under them: about 6 across at 1440px with the details pane open. A layout picked after this default stays. */
export const DEFAULT_BROWSE_LAYOUT: BrowseLayout = 'named';

export function isBrowseLayout(value: unknown): value is BrowseLayout {
    return BROWSE_LAYOUTS.some((entry) => entry.layout === value);
}

/**
 * Reads the stored layout (useLocalStorage keeps it as JSON): anything that isn't one of the layouts, such as a value
 * from a later version or a hand-edited one, falls back to the default.
 */
export function parseBrowseLayout(stored: string): BrowseLayout {
    try {
        const value: unknown = JSON.parse(stored);

        return isBrowseLayout(value) ? value : DEFAULT_BROWSE_LAYOUT;
    } catch {
        return DEFAULT_BROWSE_LAYOUT;
    }
}

/** Only Photos and Videos have a choice; Files is a table. */
export function hasLayoutChoice(kind: DocumentKind): boolean {
    return kind === 'image' || kind === 'video';
}
