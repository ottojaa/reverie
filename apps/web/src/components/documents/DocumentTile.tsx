import { useDocumentInteraction } from '@/lib/hooks/useDocumentInteraction';
import { usePrefetchDocument } from '@/lib/hooks/usePrefetchDocument';
import { cn } from '@/lib/utils';
import type { Document } from '@reverie/shared';
import { Link } from '@tanstack/react-router';
import { memo } from 'react';
import { DocumentActionsMenu } from './DocumentCard/DocumentActionsMenu';
import { DocumentThumbnail } from './DocumentCard/DocumentThumbnail';
import { PulseOverlay } from './DocumentCard/PulseOverlay';

/** Space the name takes under a picture: the gap above it and its one line. */
export const CAPTION_GAP = 6;
export const CAPTION_HEIGHT = CAPTION_GAP + 20;

interface DocumentTileProps {
    document: Document;
    orderedIds: string[];
    width: number;
    height: number;
    /** Writes the file name under the picture (the folder grid); `height` is then the picture's, and the name adds its own line. */
    showName?: boolean;
    shouldPulse?: boolean;
    onPulseComplete?: (id: string) => void;
}

/**
 * A picture for the Names, Grid and Justified layouts: with nothing under it (Grid, Justified), or with the file name under it
 * (Names, `showName`). It selects, drags, opens and has the context menu exactly like a card (same interaction hook and
 * actions menu); a video keeps its duration badge.
 */
export const DocumentTile = memo(function DocumentTile({
    document,
    orderedIds,
    width,
    height,
    showName = false,
    shouldPulse,
    onPulseComplete,
}: DocumentTileProps) {
    const prefetchDocument = usePrefetchDocument(document);
    const interaction = useDocumentInteraction({ document, orderedIds });
    const { isSelected, isDragging, isMobile, handleClick, handleDoubleClick, dragRef, dragAttributes, gestureHandlers } = interaction;

    return (
        <DocumentActionsMenu document={document} interaction={interaction}>
            <div
                ref={dragRef}
                data-document-card
                className="relative shrink-0"
                style={{ width, height: showName ? height + CAPTION_HEIGHT : height, touchAction: isMobile ? 'pan-y' : 'none' }}
                {...dragAttributes}
                {...gestureHandlers}
                onContextMenu={isMobile ? (e) => e.preventDefault() : undefined}
            >
                <Link
                    to="/document/$id"
                    params={{ id: document.id }}
                    aria-label={document.original_filename}
                    title={document.original_filename}
                    preload="intent"
                    onClick={handleClick}
                    onDoubleClick={handleDoubleClick}
                    onMouseEnter={prefetchDocument}
                    draggable={false}
                    className={cn(
                        'block h-full w-full transition-opacity',
                        !showName && 'overflow-hidden rounded-sm',
                        !showName && isSelected && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
                        isDragging && 'cursor-grabbing opacity-50',
                    )}
                >
                    <div
                        className={cn(
                            'relative overflow-hidden',
                            showName ? 'rounded-md' : 'h-full w-full rounded-sm',
                            showName && isSelected && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
                        )}
                        style={showName ? { height } : undefined}
                    >
                        <DocumentThumbnail document={document} variant="tile" />
                        {isSelected && <div className="pointer-events-none absolute inset-0 bg-primary/15" aria-hidden />}
                    </div>
                    {showName && (
                        <span
                            className="mx-auto mt-1.5 block max-w-full truncate rounded px-1.5 text-center text-xs leading-5 text-foreground/90"
                            style={{ height: CAPTION_HEIGHT - CAPTION_GAP }}
                        >
                            {document.original_filename}
                        </span>
                    )}
                </Link>
                {shouldPulse && <PulseOverlay onComplete={() => onPulseComplete?.(document.id)} />}
            </div>
        </DocumentActionsMenu>
    );
});
