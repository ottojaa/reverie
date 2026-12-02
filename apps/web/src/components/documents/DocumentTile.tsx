import { useDocumentInteraction } from '@/lib/hooks/useDocumentInteraction';
import { usePrefetchDocument } from '@/lib/hooks/usePrefetchDocument';
import { cn } from '@/lib/utils';
import type { Document } from '@reverie/shared';
import { Link } from '@tanstack/react-router';
import { memo, useMemo } from 'react';
import { fitName, measureCaption, useCaptionFontLoaded } from '@/lib/browse/fit-name';
import { DocumentActionsMenu } from './DocumentCard/DocumentActionsMenu';
import { DocumentThumbnail } from './DocumentCard/DocumentThumbnail';
import { PulseOverlay } from './DocumentCard/PulseOverlay';

/** Space the name takes under a picture: the gap above it and its two lines, reserved for every tile so a row keeps one height. */
export const CAPTION_GAP = 6;
const CAPTION_LINE_HEIGHT = 16;
const CAPTION_LINES = 2;
const CAPTION_PADDING_X = 6;
const CAPTION_SLACK = 10;
export const CAPTION_HEIGHT = CAPTION_GAP + CAPTION_LINE_HEIGHT * CAPTION_LINES;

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
 * (Names, `showName`): two lines, and a name too long for them is cut in the middle so its end shows, with the full name as the link's title and accessible name. It selects, drags, opens and has the context menu exactly like a card (same interaction hook and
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
    const isFontLoaded = useCaptionFontLoaded();
    const caption = useMemo(
        // The margin covers what a line loses where a long word is broken, and a few pixels of difference between canvas and layout.
        () => (showName ? fitName(document.original_filename, width - CAPTION_PADDING_X * 2 - CAPTION_SLACK, measureCaption, CAPTION_LINES) : ''),
        [showName, document.original_filename, width, isFontLoaded], // isFontLoaded: the names are fitted again once the font is there,
    );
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
                            className="mx-auto mt-1.5 line-clamp-2 max-w-full overflow-hidden rounded px-1.5 text-center text-xs leading-4 text-foreground/90 [overflow-wrap:anywhere]"
                            style={{ height: CAPTION_HEIGHT - CAPTION_GAP }}
                        >
                            {caption}
                        </span>
                    )}
                </Link>
                {shouldPulse && <PulseOverlay onComplete={() => onPulseComplete?.(document.id)} />}
            </div>
        </DocumentActionsMenu>
    );
});
