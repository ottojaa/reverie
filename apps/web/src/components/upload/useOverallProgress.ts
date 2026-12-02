import { formatFileSize } from '@/lib/commonhelpers';
import { useUpload } from '@/lib/upload';
import { useMemo } from 'react';

const UPLOAD_WEIGHT = 50;
const PROCESSING_WEIGHT = 50;

export type UploadPhase = 'idle' | 'uploading' | 'processing';

export interface OverallProgress {
    percent: number;
    completedCount: number;
    total: number;
    phase: UploadPhase;
    phaseLabel: string;
}

/** One 0–100 figure for the whole queue: sending the bytes is the first half, generating previews the second. */
export function useOverallProgress(): OverallProgress {
    const { files, isUploading, uploadBytesLoaded, uploadBytesTotal } = useUpload();

    return useMemo(() => {
        const total = files.length;

        if (total === 0) return { percent: 0, completedCount: 0, total: 0, phase: 'idle', phaseLabel: '' };

        const completedCount = files.filter((f) => f.status === 'complete' || f.status === 'error').length;

        // Phase 1: Upload (0% → 50%) – smooth byte-level progress
        if (isUploading && uploadBytesTotal > 0) {
            const percent = Math.min(100, (uploadBytesLoaded / uploadBytesTotal) * UPLOAD_WEIGHT);

            return {
                percent,
                completedCount,
                total,
                phase: 'uploading',
                phaseLabel: `Uploading ${formatFileSize(uploadBytesLoaded)} of ${formatFileSize(uploadBytesTotal)}`,
            };
        }

        // Phase 2: Processing (50% → 100%) – per-file completion
        return {
            percent: UPLOAD_WEIGHT + (completedCount / total) * PROCESSING_WEIGHT,
            completedCount,
            total,
            phase: 'processing',
            phaseLabel: completedCount === total ? '' : `Generating previews — ${completedCount} of ${total}`,
        };
    }, [files, isUploading, uploadBytesLoaded, uploadBytesTotal]);
}
