import { formatFileSize } from '@/lib/commonhelpers';
import type { DocumentKind, DocumentSummaryResponse } from '@reverie/shared';
import { kindTitle } from './browse-kinds';

/** One kind's share of the Library's storage bar. */
export interface StorageSegment {
    kind: DocumentKind;
    label: string;
    bytes: number;
    /** Of the three kinds' bytes together, 0 to 100. */
    percent: number;
}

const KINDS: DocumentKind[] = ['image', 'video', 'file'];

/** The kinds largest first (a tie keeps Photos, Videos, Files order), each with its share of what the three hold together. */
export function storageSegments(summary: DocumentSummaryResponse): StorageSegment[] {
    const total = KINDS.reduce((sum, kind) => sum + summary[kind].bytes, 0);

    return KINDS.map((kind) => ({
        kind,
        label: kindTitle(kind),
        bytes: summary[kind].bytes,
        percent: total > 0 ? (summary[kind].bytes / total) * 100 : 0,
    })).sort((a, b) => b.bytes - a.bytes);
}

/** "24.1 GB of 1.10 TB", or just "24.1 GB used" for an account with no quota (the sidebar's footer treats a quota of 0 the same way). */
export function storageUsedText(usedBytes: number, quotaBytes: number): string {
    if (quotaBytes <= 0) return `${formatFileSize(usedBytes)} used`;

    return `${formatFileSize(usedBytes)} of ${formatFileSize(quotaBytes)}`;
}

/** The Library header's line: how many files, how much they weigh. */
export function librarySubtitle(summary: DocumentSummaryResponse): string {
    const count = KINDS.reduce((sum, kind) => sum + summary[kind].count, 0);
    const bytes = KINDS.reduce((sum, kind) => sum + summary[kind].bytes, 0);

    return `${count} ${count === 1 ? 'file' : 'files'} · ${formatFileSize(bytes)}`;
}
