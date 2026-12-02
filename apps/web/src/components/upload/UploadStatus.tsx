import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Check, ChevronUp, Loader2, Upload } from 'lucide-react';
import { DuplicateReviewDialog } from './DuplicateReviewDialog';
import { UploadPopover } from './UploadPopover';
import { useUploadController, type UploadController } from './useUploadController';

/** What the queue is doing, in a few words for the status bar. */
function toSummary(upload: UploadController): string {
    const { stats, progress } = upload;

    if (upload.isSuccess) return `${stats.complete} uploaded`;

    if (progress.phase === 'uploading' || stats.processing > 0) return progress.phaseLabel;

    if (stats.queued > 0 && stats.error > 0) return `${stats.queued} ready · ${stats.error} failed`;

    if (stats.queued > 0) return `${stats.queued} ready`;

    return `${stats.error} failed`;
}

/** The send button: as soon as files are waiting, it says where they will go. */
function SendButton({ upload }: { upload: UploadController }) {
    const { uploadCheck } = upload;

    if (!upload.hasQueued) return null;

    return (
        <Button size="xs" disabled={upload.isBusy} onClick={uploadCheck.check} title="Check for duplicates, then upload">
            {upload.isBusy ? <Loader2 className="size-3 animate-spin" /> : <Upload className="size-3" />}
            Upload to {upload.folderName ?? (upload.targetFolderId ? 'this folder' : 'the top level')}
        </Button>
    );
}

/** The upload end of the status bar: nothing until files are queued, then progress, the queue's popover and the duplicate review. */
export function UploadStatus() {
    const upload = useUploadController();
    const { review } = upload.uploadCheck;

    if (upload.files.length === 0) return null;

    return (
        <div className="flex items-center gap-2">
            <Popover open={upload.isPopoverOpen} onOpenChange={upload.setIsPopoverOpen}>
                <PopoverTrigger asChild>
                    <Button variant="ghost" size="xs" aria-label="Upload queue">
                        {upload.isSuccess ? <Check className="size-3 text-success" /> : <ChevronUp className="size-3" />}
                        {toSummary(upload)}
                        {upload.hasStarted && (
                            <span
                                className="h-1 w-20 overflow-hidden rounded-full bg-muted"
                                role="progressbar"
                                aria-valuenow={Math.round(upload.progress.percent)}
                            >
                                <span className="block h-full bg-primary transition-[width]" style={{ width: `${upload.progress.percent}%` }} />
                            </span>
                        )}
                    </Button>
                </PopoverTrigger>
                <PopoverContent align="end" side="top" className="w-96 max-w-[calc(100vw-1rem)]" data-keep-selection="">
                    <UploadPopover upload={upload} />
                </PopoverContent>
            </Popover>
            <SendButton upload={upload} />
            {review && (
                <DuplicateReviewDialog
                    items={review.items}
                    cleanCount={review.cleanCount}
                    folderName={upload.targetFolderId ? upload.folderName : 'the top level'}
                    onConfirm={upload.uploadCheck.confirm}
                    onCancel={upload.uploadCheck.cancel}
                />
            )}
        </div>
    );
}
