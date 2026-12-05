import { useNavItem } from '@/lib/browse/nav/NavContext';
import { useDocumentInteraction } from '@/lib/hooks/useDocumentInteraction';
import { usePrefetchDocument } from '@/lib/hooks/usePrefetchDocument';
import type { Document, ThumbnailSize } from '@reverie/shared';
import { Link } from '@tanstack/react-router';

import { DocumentActionsMenu } from './DocumentActionsMenu';
import { DocumentCardVisual } from './DocumentCardVisual';

interface DocumentCardProps {
    document: Document;
    getOrderedIds?: () => readonly string[];
    shouldPulse?: boolean;
    onPulseComplete?: () => void;
    className?: string;
    /** 'name' leaves the size and date off the footer. */
    look?: 'details' | 'name';
    /** The rendition to load; the largest when not given. */
    thumbnailSize?: ThumbnailSize | undefined;
}

export function DocumentCard({ document, getOrderedIds, shouldPulse, onPulseComplete, className, look = 'details', thumbnailSize }: DocumentCardProps) {
    const prefetchDocument = usePrefetchDocument(document);
    const interaction = useDocumentInteraction({ document, getOrderedIds });
    const { isSelected, isDragging, isMobile, handleClick, handleDoubleClick, dragRef, dragAttributes, gestureHandlers } = interaction;
    const nav = useNavItem(document.id, isSelected);

    return (
        <DocumentActionsMenu document={document} interaction={interaction}>
            <div
                ref={dragRef}
                data-document-card
                {...nav}
                className="relative"
                style={{ touchAction: isMobile ? 'pan-y' : 'none' }}
                {...dragAttributes}
                {...gestureHandlers}
                onContextMenu={isMobile ? (e) => e.preventDefault() : undefined}
            >
                <Link
                    to="/document/$id"
                    params={{ id: document.id }}
                    preload="intent"
                    onClick={handleClick}
                    onDoubleClick={handleDoubleClick}
                    onMouseEnter={prefetchDocument}
                    draggable={false}
                >
                    <DocumentCardVisual
                        document={document}
                        isSelected={isSelected}
                        isDragging={isDragging}
                        shouldPulse={shouldPulse}
                        onPulseComplete={onPulseComplete}
                        className={className}
                        look={look}
                        thumbnailSize={thumbnailSize}
                    />
                </Link>
            </div>
        </DocumentActionsMenu>
    );
}
