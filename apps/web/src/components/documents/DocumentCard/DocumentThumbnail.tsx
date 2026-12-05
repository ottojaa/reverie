import { formatDuration } from '@/components/document-viewer/insights/media-facts';
import { FileTypeIcon, getFileExtension, getFileTypeConfig } from '@/components/ui/FileTypeIcon';
import { ImageLoader } from '@/components/ui/image-loader';
import { getThumbnailUrl } from '@/lib/commonhelpers';
import { cn } from '@/lib/utils';
import { documentKindOf, type Document } from '@reverie/shared';
import { Play } from 'lucide-react';
import { memo, useRef } from 'react';

interface DocumentThumbnailProps {
    document: Document;
    /** `card` is the 4:3 picture above a footer; `tile` fills whatever box it is in, with no play button; a compact tile without a picture names its extension. */
    variant?: 'card' | 'tile';
    /** The rendition to load: small boxes (a table row, a dashboard card) need no more than `sm` or `md`. */
    size?: 'sm' | 'md' | 'lg';
    /** The video's length badge, bottom left. Off where a caption or a tiny box sits over it. */
    showDuration?: boolean;
    /** Zoomed out: a small play button and extension badge on a card; on a tile a small play glyph in place of the duration, and the extension in place of the icon on a file without a picture. */
    isCompact?: boolean;
}

export const DocumentThumbnail = memo(function DocumentThumbnail({
    document,
    variant = 'card',
    size = 'lg',
    showDuration = true,
    isCompact = false,
}: DocumentThumbnailProps) {
    const isTile = variant === 'tile';
    const thumbnailRef = useRef<HTMLDivElement>(null);
    const fileConfig = getFileTypeConfig(document.mime_type, document.original_filename);
    const extension = getFileExtension(document.original_filename);
    const thumbnailUrl = getThumbnailUrl(document, size);
    const isVideo = documentKindOf(document.mime_type) === 'video';
    const hasThumbnail = document.thumbnail_urls && document.thumbnail_status === 'complete';
    // A small tile has no name under it, so a file without a picture says what it is by its extension instead of by one icon.
    const isNamedByExtension = isTile && isCompact && extension !== '';

    return (
        <div data-picture-of={document.id} className={cn('relative overflow-hidden bg-muted', isTile ? 'h-full w-full' : 'aspect-4/3')}>
            {hasThumbnail && thumbnailUrl ? (
                <>
                    {document.thumbnail_blurhash && (
                        <div
                            className="absolute inset-0 bg-cover bg-center"
                            style={{
                                background: `linear-gradient(135deg, ${fileConfig.bgColor}, ${fileConfig.bgColor})`,
                            }}
                        />
                    )}
                    <div className="absolute inset-0 h-full w-full object-cover transition-transform group-hover:scale-105">
                        <ImageLoader
                            ref={thumbnailRef}
                            hash={document.thumbnail_blurhash ?? ''}
                            url={thumbnailUrl}
                            style={{ objectFit: 'cover', height: '100%', width: '100%' }}
                        />
                    </div>

                    {!isTile && isVideo && (
                        <div className="absolute inset-0 flex items-center justify-center bg-black/30">
                            <div className={cn('rounded-full bg-white/90 shadow-md dark:bg-black/40', isCompact ? 'p-1.5' : 'p-3')}>
                                <Play className={cn('text-foreground fill-foreground', isCompact ? 'size-3' : 'size-8')} />
                            </div>
                        </div>
                    )}

                    {isTile && isCompact && isVideo && (
                        <div className="absolute bottom-0.5 left-0.5 rounded-full bg-black/60 p-1">
                            <Play className="size-2.5 fill-white text-white" />
                        </div>
                    )}
                </>
            ) : (
                <div className={cn('flex h-full w-full items-center justify-center', fileConfig.bgColor)}>
                    {isNamedByExtension ? (
                        <span className={cn('max-w-[90%] truncate rounded bg-background/60 px-1.5 py-0.5 text-[10px] font-bold uppercase', fileConfig.color)}>
                            {extension}
                        </span>
                    ) : (
                        <FileTypeIcon mimeType={document.mime_type} filename={document.original_filename} size="xl" className="opacity-80" />
                    )}
                </div>
            )}

            {showDuration && !(isTile && isCompact) && isVideo && document.duration_seconds != null && (
                <div className="absolute bottom-2 left-2 rounded bg-black/60 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white backdrop-blur-sm">
                    {formatDuration(document.duration_seconds)}
                </div>
            )}

            {!isTile && extension && (
                <div
                    className={cn(
                        'absolute rounded bg-black/60 font-bold uppercase text-white backdrop-blur-sm',
                        isCompact ? 'bottom-1 right-1 px-1 text-[9px]' : 'bottom-2 right-2 px-1.5 py-0.5 text-[10px]',
                    )}
                >
                    .{extension.toLowerCase()}
                </div>
            )}
        </div>
    );
});
