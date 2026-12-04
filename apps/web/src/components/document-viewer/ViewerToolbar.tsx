import { TeachLabelDialog } from '@/components/taught-labels/TeachLabelDialog';
import { Button } from '@/components/ui/button';
import { useFavouriteAction } from '@/lib/api/favourites';
import { buildDownloadUrl } from '@/lib/commonhelpers';
import { cn } from '@/lib/utils';
import { toDownloadName, type Document } from '@reverie/shared';
import { useRouter } from '@tanstack/react-router';
import { ArrowLeft, Download, Edit3, Images, Pencil, Star, Tag } from 'lucide-react';
import { motion } from 'motion/react';
import { useCallback, useState } from 'react';
import { InsightTitle } from './insights/InsightTitle';
import { SimilarImagesDialog } from './SimilarImagesDialog';

interface ViewerToolbarProps {
    document: Document;
    fileUrl: string | null;
    isInsightsOpen: boolean;
    onToggleInsights: () => void;
    /** Whether this file type supports editing */
    canEdit?: boolean;
    /** Whether edit mode is active (e.g. image editor) */
    isEditMode?: boolean;
    /** Toggle edit mode */
    onToggleEdit?: () => void;
    /** Where the document sits in the list it was opened from, shown after its type; none when it was not opened from a list. */
    counter?: { position: number; total: number } | null;
}

export function ViewerToolbar({
    document,
    fileUrl,
    isInsightsOpen,
    onToggleInsights,
    canEdit = false,
    isEditMode = false,
    onToggleEdit,
    counter = null,
}: ViewerToolbarProps) {
    const router = useRouter();
    const [isSimilarOpen, setIsSimilarOpen] = useState(false);
    const [isTeachOpen, setIsTeachOpen] = useState(false);
    const isImage = document.mime_type.startsWith('image/');
    const isTextLike = document.mime_type.startsWith('text/') || document.mime_type === 'application/json';

    const favourite = useFavouriteAction([{ type: 'document', id: document.id }]);

    const handleDownload = useCallback(() => {
        if (!fileUrl) return;

        // Navigate to the signed URL with ?download=1 so the server sets
        // Content-Disposition: attachment. This downloads on every browser
        // (incl. iOS Safari) and streams directly — no fetch/CORS/blob dance.
        const a = window.document.createElement('a');

        a.href = buildDownloadUrl(fileUrl, toDownloadName(document));
        a.rel = 'noopener';
        a.click();
    }, [fileUrl, document]);

    return (
        <motion.div
            initial={{ opacity: 0, y: -12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-x-0 top-0 z-30 flex items-center justify-between gap-3 px-4 py-3 md:px-6"
        >
            {/* Glass background */}
            <div className="absolute inset-0 bg-background/70 backdrop-blur-xl mask-[linear-gradient(to_bottom,black_70%,transparent)]" />

            {/* Left: back + title / AI insight teaser */}
            <div className="relative z-10 flex min-w-0 items-center gap-2">
                <Button variant="ghost" size="icon-sm" className="shrink-0" onClick={() => router.history.back()}>
                    <ArrowLeft className="size-4" />
                </Button>

                <InsightTitle document={document} isOpen={isInsightsOpen} onToggle={onToggleInsights} counter={counter} />
            </div>

            {/* Right: actions */}
            <div className="relative z-10 flex items-center gap-3">
                {/* Edit button (text files use inline edit; images use image editor) */}
                {!isTextLike && (
                    <Button
                        variant="ghost"
                        size="icon-sm"
                        disabled={!canEdit}
                        onClick={canEdit ? onToggleEdit : undefined}
                        title={canEdit ? (isEditMode ? 'Exit edit' : 'Edit') : 'Editing coming soon'}
                        className={cn('text-muted-foreground', canEdit && isEditMode && 'bg-primary/10 text-primary')}
                    >
                        {canEdit ? <Edit3 className="size-4" /> : <Pencil className="size-4" />}
                    </Button>
                )}

                {isImage && (
                    <>
                        <Button variant="ghost" size="icon-sm" onClick={() => setIsSimilarOpen(true)} title="Similar images" className="text-muted-foreground">
                            <Images className="size-4" />
                        </Button>
                        <SimilarImagesDialog documentId={document.id} open={isSimilarOpen} onOpenChange={setIsSimilarOpen} />
                        <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => setIsTeachOpen(true)}
                            title="Teach label…"
                            aria-label="Teach label"
                            className="text-muted-foreground"
                        >
                            <Tag className="size-4" />
                        </Button>
                        <TeachLabelDialog documentIds={[document.id]} open={isTeachOpen} onOpenChange={setIsTeachOpen} />
                    </>
                )}

                {/* Favourite */}
                <Button
                    variant="ghost"
                    size="icon-sm"
                    onClick={favourite.toggle}
                    title={favourite.label}
                    aria-label={favourite.label}
                    aria-pressed={favourite.isStarred}
                    className="text-muted-foreground"
                >
                    <Star className={cn('size-4 transition-colors', favourite.isStarred && 'fill-current text-foreground')} />
                </Button>

                {/* Download */}
                {fileUrl && (
                    <Button variant="ghost" size="icon-sm" onClick={handleDownload} title="Download" className="text-muted-foreground">
                        <Download className="size-4" />
                    </Button>
                )}
            </div>
        </motion.div>
    );
}
