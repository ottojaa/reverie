import { useFileHashes } from '@/lib/hash/useFileHashes';
import { useIsFolderGone } from '@/lib/folders/gone';
import { findFolder } from '@/lib/folders/tree.js';
import { useSections } from '@/lib/sections';
import { isRetryable, useUpload } from '@/lib/upload';
import { useQueryClient } from '@tanstack/react-query';
import { useParams } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useOverallProgress } from './useOverallProgress';
import { useUploadCheck } from './useUploadCheck';

/** How long the finished queue stays up before it is cleared and the lists refetch. */
const ALL_COMPLETE_CLOSE_DELAY_MS = 2000;

/** Once every file is through: after a beat, clear the queue, refresh what it touched and say how many arrived. */
function useCompletionHousekeeping(): boolean {
    const { files, stats, setIsPopoverOpen, clearCompleted, clearFailed, recordCompletedDocumentIds } = useUpload();
    const queryClient = useQueryClient();
    const [isSuccess, setIsSuccess] = useState(false);
    const hasStarted = useRef(false);
    const allComplete = stats.total > 0 && stats.complete === stats.total;
    const allCompleteRef = useRef(allComplete);

    allCompleteRef.current = allComplete;

    useEffect(() => {
        if (!allComplete) {
            hasStarted.current = false;

            return;
        }

        // Already started (the effect re-ran because files or another dependency changed): don't start again
        if (hasStarted.current) return;

        hasStarted.current = true;
        recordCompletedDocumentIds(files.filter((f) => f.status === 'complete' && f.documentId).map((f) => f.documentId!));
        setIsSuccess(true);

        const n = stats.complete;
        const timer = setTimeout(() => {
            setIsPopoverOpen(false);
            clearCompleted();
            clearFailed();
            queryClient.invalidateQueries({ queryKey: ['documents'] });
            queryClient.invalidateQueries({ queryKey: ['sections'] });
            queryClient.invalidateQueries({ queryKey: ['user'] });
            toast.success(n === 1 ? '1 document uploaded' : `${n} documents uploaded`);
        }, ALL_COMPLETE_CLOSE_DELAY_MS);

        return () => {
            // Only when leaving the all-complete state: a dependency change must not cancel the countdown
            if (allCompleteRef.current) return;

            clearTimeout(timer);
            setIsSuccess(false);
        };
    }, [allComplete, stats.complete, setIsPopoverOpen, queryClient, clearCompleted, clearFailed, files, recordCompletedDocumentIds]);

    return isSuccess;
}

/**
 * Everything behind the upload section of the status bar: where the files go, the duplicate check, progress, and the
 * housekeeping once they are all through. Mounted once, in the status bar, so it runs whether or not the popover is open.
 */
export function useUploadController() {
    const upload = useUpload();
    const { files, stats, isUploading } = upload;
    const params = useParams({ strict: false });
    const currentSectionId = (params as { sectionId?: string }).sectionId;
    const { data: sectionsTree = [] } = useSections();
    // Undefined follows the page: the folder in the URL, else the top level (null).
    const [picked, setPicked] = useState<string | null>();
    // A picked folder trashed since is no destination: the choice goes back to following the page.
    const isPickGone = useIsFolderGone(picked);
    const targetFolderId = picked === undefined || isPickGone ? (currentSectionId ?? null) : picked;

    useEffect(() => {
        setPicked(undefined);
    }, [currentSectionId]);

    const hashes = useFileHashes(files);
    const uploadCheck = useUploadCheck({ files, hashes, folderId: targetFolderId, startUpload: upload.startUpload, removeFile: upload.removeFile });
    const progress = useOverallProgress();
    const isSuccess = useCompletionHousekeeping();

    return {
        ...upload,
        hashes,
        uploadCheck,
        progress,
        isSuccess,
        targetFolderId,
        setPicked,
        folderName: targetFolderId ? findFolder(sectionsTree, targetFolderId)?.name : undefined,
        hasQueued: stats.queued > 0,
        hasFailed: stats.error > 0,
        hasRetryable: files.some(isRetryable),
        hasStarted: stats.uploading > 0 || stats.processing > 0 || stats.complete > 0,
        isBusy: isUploading || uploadCheck.isChecking || uploadCheck.isHashing,
    };
}

export type UploadController = ReturnType<typeof useUploadController>;
