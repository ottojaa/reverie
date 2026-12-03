import { getFileTypeConfig } from '@/components/ui/FileTypeIcon';
import { fileTypeLabel } from '@/lib/browse/file-type-label';
import { getThumbnailUrl } from '@/lib/commonhelpers';
import { cn } from '@/lib/utils';
import type { Document } from '@reverie/shared';

type ThumbDocument = Pick<Document, 'mime_type' | 'original_filename' | 'thumbnail_urls' | 'thumbnail_status'>;

interface RowThumbProps {
    document: ThumbDocument;
    className?: string;
}

/** A table row's picture: the document's thumbnail, or its extension on the file-type tint when it has none. */
export function RowThumb({ document, className }: RowThumbProps) {
    const url = document.thumbnail_status === 'complete' ? getThumbnailUrl(document, 'sm') : null;
    const config = getFileTypeConfig(document.mime_type, document.original_filename);
    const typeLabel = fileTypeLabel(document.mime_type, document.original_filename);

    if (url) return <img src={url} alt="" loading="lazy" decoding="async" draggable={false} className={cn('size-full rounded-lg object-cover', className)} />;

    return (
        <span
            className={cn(
                'flex size-full items-center justify-center rounded-lg font-mono text-[10px] font-semibold uppercase',
                config.bgColor,
                config.color,
                className,
            )}
            aria-hidden
        >
            {typeLabel}
        </span>
    );
}
