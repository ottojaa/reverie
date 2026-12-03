import type { DocumentSummaryResponse, FolderWithChildren } from '@reverie/shared';
import { toOwnCount, toTotalCount } from './tree.js';

export function toFileCountText(count: number): string {
    return `${count} ${count === 1 ? 'file' : 'files'}`;
}

/** A folder counts its subfolders' files too, as the sidebar does, and says how many are further down: the page lists only its own. */
export function toFolderSubtitle(folder: FolderWithChildren): string {
    const total = toTotalCount(folder);
    const below = total - toOwnCount(folder);

    return below > 0 ? `${toFileCountText(total)} · ${below} in subfolders` : toFileCountText(total);
}

interface PageSubtitleInput {
    /** The open folder; null for the whole library. */
    section: FolderWithChildren | null;
    isLocked: boolean;
    summary: DocumentSummaryResponse | undefined;
}

/** The teal line under a folder page's title: the folder's count, or the library's own while its totals load none. */
export function toPageSubtitle({ section, isLocked, summary }: PageSubtitleInput): string | null {
    if (section) return section.locked || isLocked ? null : toFolderSubtitle(section);

    if (isLocked || !summary) return null;

    return toFileCountText(summary.image.count + summary.video.count + summary.file.count);
}
