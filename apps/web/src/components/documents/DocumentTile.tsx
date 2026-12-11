import { FavouriteStar } from '@/components/favourites/StarBadge';
import { useNavItem } from '@/lib/browse/nav/NavContext';
import { useDocumentInteraction } from '@/lib/hooks/useDocumentInteraction';
import { documentHref } from '@/lib/documentHref';
import { usePrefetchDocument } from '@/lib/hooks/usePrefetchDocument';
import { cn } from '@/lib/utils';
import type { Document, ThumbnailSize } from '@reverie/shared';
import { memo } from 'react';
import { DocumentActionsMenu } from './DocumentCard/DocumentActionsMenu';
import { DocumentThumbnail } from './DocumentCard/DocumentThumbnail';
import { PulseOverlay } from './DocumentCard/PulseOverlay';

interface DocumentTileProps {
    document: Document;
    getOrderedIds: () => readonly string[];
    width: number;
    height: number;
    /** The rendition to load; the largest when not given. */
    thumbnailSize?: ThumbnailSize | undefined;
    /** A small tile (zoomed out): a small play glyph in place of the duration badge, a thin selection ring, a small star. */
    isCompact?: boolean;
    shouldPulse?: boolean;
    onPulseComplete?: (id: string) => void;
}

/** The tile's frame around its picture: rounded, clipped, with the selection ring and the drag fade. */
export function tileFrameClassName(isSelected: boolean, isCompact: boolean, isDragging: boolean): string {
    return cn(
        'block h-full w-full overflow-hidden rounded-sm transition-opacity',
        isSelected && (isCompact ? 'ring-2 ring-inset ring-primary' : 'ring-2 ring-primary ring-offset-2 ring-offset-background'),
        isDragging && 'cursor-grabbing opacity-50',
    );
}

interface TileFaceProps {
    document: Document;
    thumbnailSize?: ThumbnailSize | undefined;
    isCompact: boolean;
    isSelected: boolean;
}

/** What the tile's frame holds: the picture and, when selected, its tint. */
export function DocumentTileFace({ document, thumbnailSize, isCompact, isSelected }: TileFaceProps) {
    return (
        <>
            <DocumentThumbnail document={document} variant="tile" {...(thumbnailSize ? { size: thumbnailSize } : {})} isCompact={isCompact} />
            {isSelected && <div className="pointer-events-none absolute inset-0 rounded-sm bg-primary/15" aria-hidden />}
        </>
    );
}

/** The tile's star, top right, smaller on a compact tile. */
export function DocumentTileStar({ documentId, isCompact }: { documentId: string; isCompact: boolean }) {
    return <FavouriteStar type="document" id={documentId} size="sm" className={cn('absolute z-10', isCompact ? 'top-0.5 right-0.5' : 'top-1.5 right-1.5')} />;
}

/**
 * A picture with nothing under it, for the Grid and Justified layouts. It selects, drags, opens and has the context
 * menu exactly like a card (same interaction hook and actions menu); a video keeps its duration badge.
 */
export const DocumentTile = memo(function DocumentTile({
    document,
    getOrderedIds,
    width,
    height,
    thumbnailSize,
    isCompact = false,
    shouldPulse,
    onPulseComplete,
}: DocumentTileProps) {
    const { warm, preloadRoute } = usePrefetchDocument(document);
    const interaction = useDocumentInteraction({ document, getOrderedIds });
    const { isSelected, isDragging, isMobile, handleClick, handleDoubleClick, dragRef, dragAttributes, gestureHandlers } = interaction;
    const nav = useNavItem(document.id, isSelected);

    return (
        <DocumentActionsMenu document={document} interaction={interaction}>
            <div
                ref={dragRef}
                data-document-card={document.id}
                {...nav}
                className="relative shrink-0"
                style={{ width, height, touchAction: isMobile ? 'pan-y' : 'none' }}
                {...dragAttributes}
                {...gestureHandlers}
                onContextMenu={isMobile ? (e) => e.preventDefault() : undefined}
            >
                <a
                    href={documentHref(document.id)}
                    aria-label={document.original_filename}
                    title={document.original_filename}
                    onClick={handleClick}
                    onDoubleClick={handleDoubleClick}
                    onMouseEnter={warm}
                    onFocus={preloadRoute}
                    onTouchStart={preloadRoute}
                    draggable={false}
                    className={tileFrameClassName(isSelected, isCompact, isDragging)}
                >
                    <DocumentTileFace document={document} thumbnailSize={thumbnailSize} isCompact={isCompact} isSelected={isSelected} />
                </a>
                <DocumentTileStar documentId={document.id} isCompact={isCompact} />
                {shouldPulse && <PulseOverlay onComplete={() => onPulseComplete?.(document.id)} />}
            </div>
        </DocumentActionsMenu>
    );
});
