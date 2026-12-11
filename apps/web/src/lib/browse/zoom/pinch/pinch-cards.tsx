import { DocumentCardVisual } from '@/components/documents/DocumentCard/DocumentCardVisual';
import { DocumentTileFace, DocumentTileStar, tileFrameClassName } from '@/components/documents/DocumentTile';
import { ImageEagerContext } from '@/components/ui/image-loader';
import { toFavouriteKey } from '@/lib/favourites/cache';
import { FavouriteKeysContext, type FavouriteKeys } from '@/lib/favourites/keys-context';
import type { Document } from '@reverie/shared';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { StopLayout } from './pinch-geometry';

/** Tiles narrower than this are drawn compact, as the real grid's rows draw them. */
const COMPACT_TILE_SIDE = 120;

/** What decides how a card looks besides its document and stop. */
export interface CardState {
    isSelected(id: string): boolean;
    favourites: FavouriteKeys;
    /** The card the pointer is over: its drawn copy keeps the hover lift, so the pinch does not start with a jump. */
    hoverId: string | null;
}

/** The real card's own background, border and shadow, drawn behind the drawn copy so they can stretch on their own. */
const CARD_BACKDROP = 'pz-back rounded-md bg-card border border-border/50 dark:border-border dark:shadow-none';
const TILE_BACKDROP = 'pz-back rounded-sm bg-card';

// Each document's drawn markup by how it was drawn; a document refetched is a new object, so a stale entry goes with it.
const cache = new WeakMap<Document, Map<string, string>>();

/**
 * A card or tile exactly as the real grid draws it at this stop (the same components, rendered to HTML once), without
 * its links and handlers: a drawn copy is only looked at. Its own background goes to a backdrop that stretches with the
 * row spacing; `pz-face` lets the pinch's CSS take the background off the face.
 */
function toFaceElement(document: Document, layout: StopLayout, isSelected: boolean): ReactElement {
    if (layout.look !== 'picture') {
        return (
            <DocumentCardVisual
                document={document}
                isSelected={isSelected}
                isDragging={false}
                className="pz-face"
                look={layout.look}
                thumbnailSize={layout.thumbnail}
            />
        );
    }

    const isCompact = Math.min(layout.width, layout.height) < COMPACT_TILE_SIDE;

    return (
        <div className="relative h-full w-full">
            <div className={tileFrameClassName(isSelected, isCompact, false)}>
                <DocumentTileFace document={document} thumbnailSize={layout.thumbnail} isCompact={isCompact} isSelected={isSelected} />
            </div>
            <DocumentTileStar documentId={document.id} isCompact={isCompact} />
        </div>
    );
}

/** A card's drawn face, from the cache when it has been drawn before (as `warmPinchCards` does ahead of a pinch). */
export function toFaceHtml(document: Document, layout: StopLayout, state: Omit<CardState, 'hoverId'>): string {
    const isSelected = state.isSelected(document.id);
    const isStarred = state.favourites.keys.has(toFavouriteKey('document', document.id));
    const key = `${layout.look}:${layout.thumbnail}:${layout.look === 'picture' ? Math.min(layout.width, layout.height) < COMPACT_TILE_SIDE : ''}:${isSelected}:${isStarred}`;
    const entries = cache.get(document) ?? new Map<string, string>();
    const cached = entries.get(key);

    if (cached !== undefined) return cached;

    const html = renderToStaticMarkup(
        <FavouriteKeysContext.Provider value={state.favourites}>
            <ImageEagerContext.Provider value>{toFaceElement(document, layout, isSelected)}</ImageEagerContext.Provider>
        </FavouriteKeysContext.Provider>,
        // React hoists an image preload link for every picture; the drawn copy has no head to put it in.
    ).replace(/<link [^>]*>/g, '');

    entries.set(key, html);
    cache.set(document, entries);

    return html;
}

/** One drawn card in its row: its backdrop (for the row's strip, which stretches them all at once) and its face. */
export interface DrawnCard {
    backdrop: string;
    face: string;
}

/** One drawn card `left` px into its row: a backdrop that carries the card's background, and the real card's face. */
export function toDrawnCard(document: Document, layout: StopLayout, left: number, state: CardState): DrawnCard {
    const isHovered = layout.look !== 'picture' && state.hoverId === document.id;
    const hover = isHovered ? ' pz-hover' : '';
    const backdrop = layout.look === 'picture' ? TILE_BACKDROP : `${CARD_BACKDROP} ${isHovered ? 'shadow-lg' : 'shadow-md'}`;
    const size = layout.look === 'picture' ? `width:${layout.width}px;height:${layout.height}px` : `width:${layout.width}px`;

    return {
        backdrop: `<div class="${backdrop}${hover}" style="left:${left}px;width:${layout.width}px;height:${layout.height}px"></div>`,
        face: `<div class="pz-card${hover}" style="left:${left}px;${size}">${toFaceHtml(document, layout, state)}</div>`,
    };
}
