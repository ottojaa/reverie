import { formatDate, formatFileSize } from '@/lib/commonhelpers';
import type { Document } from '@reverie/shared';
import { memo } from 'react';

interface DocumentInfoFooterProps {
    document: Document;
    /** Zoomed out: the name alone in a short footer, 12 px. */
    isNameOnly?: boolean;
}

export const DocumentInfoFooter = memo(function DocumentInfoFooter({ document, isNameOnly = false }: DocumentInfoFooterProps) {
    if (isNameOnly) {
        return (
            <div className="px-2 py-1.5">
                <p className="truncate text-xs font-medium leading-4" title={document.original_filename}>
                    {document.original_filename}
                </p>
            </div>
        );
    }

    return (
        <div className="p-3">
            <p className="truncate text-sm font-medium" title={document.original_filename}>
                {document.original_filename}
            </p>
            <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                <span>{formatFileSize(document.size_bytes)}</span>
                <span>•</span>
                <span>{formatDate(document.created_at)}</span>
            </div>
        </div>
    );
});
