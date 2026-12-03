import { FavouriteStar } from '@/components/favourites/StarBadge';
import { getFileTypeConfig } from '@/components/ui/FileTypeIcon';
import { fileTypeLabel } from '@/lib/browse/file-type-label';
import { formatAddedDate } from '@/lib/browse/format-added';
import { formatFileSize } from '@/lib/commonhelpers';
import { useNavItem } from '@/lib/browse/nav/NavContext';
import { useDocumentInteraction } from '@/lib/hooks/useDocumentInteraction';
import { cn } from '@/lib/utils';
import type { Document } from '@reverie/shared';
import { Link } from '@tanstack/react-router';
import { memo, useState } from 'react';

import { DocumentActionsButton, DocumentActionsMenu } from './DocumentCard/DocumentActionsMenu';
import { RowThumb } from './RowThumb';
import { ROW_APPEAR_CLASS, type TableDensity } from './TableShell';

interface DocumentRowProps {
    document: Document;
    orderedIds: string[];
    /** Grid template shared with the table header, so the columns line up. */
    columns: string;
    /** The folder's name, or null for no Folder column. */
    folderName: string | null | undefined;
    style: React.CSSProperties;
    /**
     * `badge` (the Files table) shows the extension on its tint; `thumbnail` (Recently added) shows the picture in a larger
     * box, behind a gap where a group row has its chevron so the pictures of all rows line up.
     */
    leading?: 'badge' | 'thumbnail';
    /** A member of an expanded group: set in from the edge, on a darker band. */
    member?: boolean;
    density?: TableDensity;
    /** Fade in on first mount (the row's first showing in its list); a row drawn again later does not. */
    appear?: boolean;
}

/** A touch screen's way to a row's actions, at the visible end of the row. Presses on it and in its menu are not the row's. */
function RowActions({ background }: { background: string }) {
    const keepFromRow = (e: React.SyntheticEvent) => e.stopPropagation();

    return (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-end" onMouseDown={keepFromRow} onTouchStart={keepFromRow}>
            <div className="pointer-events-auto sticky right-1 rounded-md bg-card">
                <DocumentActionsButton className={background} />
            </div>
        </div>
    );
}

/** One row of the Files table. Selects, drags and opens like a card in the grid, with the same actions. */
export const DocumentRow = memo(function DocumentRow({
    document,
    orderedIds,
    columns,
    folderName,
    style,
    leading = 'badge',
    member = false,
    density = 'comfortable',
    appear = false,
}: DocumentRowProps) {
    const isCompact = density === 'compact';
    // Frozen at mount: the list marks the row as seen once it is drawn, and that must not cut the fade short.
    const [fadesIn] = useState(appear);
    const interaction = useDocumentInteraction({ document, orderedIds });
    const { isSelected, isDragging, isMobile, handleClick, handleDoubleClick, handleKeyDown, dragRef, gestureHandlers } = interaction;
    const nav = useNavItem(document.id, isSelected);
    const config = getFileTypeConfig(document.mime_type, document.original_filename);
    const label = fileTypeLabel(document.mime_type, document.original_filename);
    const showFolder = folderName !== undefined;
    // The menu button covers the row's text, so it shows the same background as the row, over the table's.
    const background = cn(member && 'bg-background/50', isSelected && 'bg-primary/12 dark:bg-primary/15');

    return (
        <DocumentActionsMenu document={document} interaction={interaction} isButtonOnly={isMobile}>
            <div
                ref={dragRef}
                data-document-card
                {...nav}
                className={cn('absolute left-0 right-0', isDragging && 'opacity-50', fadesIn && ROW_APPEAR_CLASS)}
                style={{ ...style, touchAction: isMobile ? 'pan-y' : 'none' }}
                {...gestureHandlers}
                onContextMenu={isMobile ? (e) => e.preventDefault() : undefined}
            >
                <Link
                    to="/document/$id"
                    params={{ id: document.id }}
                    preload="intent"
                    onClick={handleClick}
                    onDoubleClick={handleDoubleClick}
                    onKeyDown={handleKeyDown}
                    draggable={false}
                    className={cn(
                        'grid h-full items-center border-t border-border/60 px-4 text-sm transition-colors hover:bg-muted/50',
                        isCompact ? 'gap-3' : 'gap-4',
                        member && 'pl-6',
                        background,
                        'focus-visible:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary',
                        isSelected && 'hover:bg-primary/15 focus-visible:bg-primary/15',
                    )}
                    style={{ gridTemplateColumns: columns }}
                >
                    <span className="flex min-w-0 items-center gap-3">
                        {leading === 'thumbnail' ? (
                            <>
                                <span className="w-3.5 shrink-0" aria-hidden />
                                <span className={cn('shrink-0', isCompact ? 'size-7' : 'size-9')}>
                                    <RowThumb document={document} className={isCompact ? 'rounded-md text-[9px]' : undefined} />
                                </span>
                            </>
                        ) : (
                            <span
                                className={cn(
                                    'flex size-8 shrink-0 items-center justify-center rounded-lg font-mono text-[10px] font-semibold uppercase',
                                    config.bgColor,
                                    config.color,
                                )}
                                aria-hidden
                            >
                                {label}
                            </span>
                        )}
                        <span className="truncate font-medium" title={document.original_filename}>
                            {document.original_filename}
                        </span>
                        <FavouriteStar type="document" id={document.id} size="sm" />
                    </span>
                    {showFolder && <span className="truncate text-muted-foreground">{folderName ?? '—'}</span>}
                    <span className="text-right font-mono text-[13px] text-muted-foreground">{formatFileSize(document.size_bytes)}</span>
                    <span className="truncate text-muted-foreground">{formatAddedDate(document.created_at)}</span>
                </Link>
                {isMobile && <RowActions background={background} />}
            </div>
        </DocumentActionsMenu>
    );
});
