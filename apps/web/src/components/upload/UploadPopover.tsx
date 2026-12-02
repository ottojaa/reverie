import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { AlertCircle, Loader2, RefreshCw, Upload } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AnimatedCheckCircle } from './AnimatedCheckCircle';
import { UploadDestinationMenu } from './UploadDestinationMenu';
import { UploadFileItem } from './UploadFileItem';
import type { UploadController } from './useUploadController';

/** Linear progress bar. It has no exit animation: a leaving element keeps its last render, which would still count the bytes of files that have just failed. */
function ProgressSection({ upload }: { upload: UploadController }) {
    const { percent, completedCount, total, phase, phaseLabel } = upload.progress;

    return (
        <AnimatePresence initial={false}>
            {upload.hasStarted && (
                <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    transition={{ duration: 0.2 }}
                    className="space-y-2 overflow-hidden"
                >
                    <div className="flex items-center justify-center gap-2">
                        {upload.isSuccess ? (
                            <span className="flex items-center gap-1.5 text-sm text-success">
                                <AnimatedCheckCircle />
                            </span>
                        ) : (
                            phase !== 'idle' && (
                                <span className={cn('rounded-full bg-accent/15 px-2.5 py-0.5 text-xs font-medium text-accent')}>
                                    {phase === 'uploading' ? 'Uploading' : 'Processing'}
                                </span>
                            )
                        )}
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                        <motion.div
                            className="h-full rounded-full bg-primary"
                            initial={false}
                            animate={{ width: `${percent}%` }}
                            transition={{ type: 'spring', stiffness: 100, damping: 20 }}
                        />
                    </div>
                    <p className="text-center text-sm text-muted-foreground">{phaseLabel || `${completedCount} of ${total} files complete`}</p>
                </motion.div>
            )}
        </AnimatePresence>
    );
}

function FileList({ upload }: { upload: UploadController }) {
    return (
        <div className="max-h-72 overflow-y-auto">
            <AnimatePresence initial={false}>
                {upload.files.map((file) => (
                    <motion.div
                        key={file.id}
                        initial={{ opacity: 0, height: 0, marginBottom: 0 }}
                        animate={{ opacity: 1, height: 'auto', marginBottom: 8 }}
                        exit={{ opacity: 0, height: 0, marginBottom: 0 }}
                        className="overflow-hidden"
                    >
                        <UploadFileItem
                            file={file}
                            hash={upload.hashes[file.id]}
                            onRemove={upload.removeFile}
                            onRetry={upload.retryFile}
                            disableExitAnimation
                        />
                    </motion.div>
                ))}
            </AnimatePresence>
        </div>
    );
}

function UploadButton({ upload }: { upload: UploadController }) {
    const { stats, uploadCheck } = upload;

    if (upload.isUploading) {
        return (
            <Button size="sm" disabled>
                <Loader2 className="mr-2 size-4 animate-spin" />
                Uploading...
            </Button>
        );
    }

    if (uploadCheck.isHashing || uploadCheck.isChecking) {
        return (
            <Button size="sm" disabled>
                <Loader2 className="mr-2 size-4 animate-spin" />
                Checking files...
            </Button>
        );
    }

    return (
        <Button size="sm" onClick={uploadCheck.check}>
            <Upload className="mr-2 size-4" />
            Upload {stats.queued} {stats.queued === 1 ? 'file' : 'files'}
        </Button>
    );
}

/** The queue behind the status bar's upload button: where the files go, how far they are, each file, and what can be done about the failed ones. */
export function UploadPopover({ upload }: { upload: UploadController }) {
    const { files, stats, isUploading, uploadCheck } = upload;
    const showFailedActions = upload.hasFailed && !isUploading;

    return (
        <div className="space-y-3">
            <div className="space-y-2">
                <p className="text-sm font-medium">
                    {isUploading ? 'Uploading' : 'Upload'} {files.length} {files.length === 1 ? 'file' : 'files'}
                </p>
                <UploadDestinationMenu folderId={upload.targetFolderId} onPick={upload.setPicked} />
            </div>
            <ProgressSection upload={upload} />
            <FileList upload={upload} />
            {showFailedActions && (
                <span className="flex items-center gap-1.5 text-sm text-destructive">
                    <AlertCircle className="size-4" />
                    {stats.error} failed
                </span>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex gap-2">
                    {showFailedActions && (
                        <>
                            <Button variant="ghost" size="sm" onClick={upload.clearFailed}>
                                Clear failed
                            </Button>
                            {upload.hasRetryable && (
                                <Button variant="outline" size="sm" disabled={uploadCheck.isChecking} onClick={uploadCheck.retry}>
                                    <RefreshCw className="mr-2 size-4" />
                                    Retry all
                                </Button>
                            )}
                        </>
                    )}
                </div>
                {upload.hasQueued && <UploadButton upload={upload} />}
            </div>
        </div>
    );
}
