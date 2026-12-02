import { LockedFolderNotice } from '@/components/folders/LockedFolderNotice';
import { firstPageTotal, useInfiniteDocuments } from '@/lib/api';
import { toOwnCount, toTotalCount } from '@/lib/folders/tree.js';
import { useDelayedFlag } from '@/lib/hooks/useDelayedFlag';
import { useLockedFolderPrompt } from '@/lib/hooks/useLockedFolderPrompt';
import { useCurrentSection } from '@/lib/sections';
import type { FolderWithChildren } from '@reverie/shared';
import { useMemo } from 'react';
import { BrowseFrame, LoadFailedBanner, SKELETON_DELAY_MS } from './BrowseFrame';
import { BrowseHeader, FolderActions } from './BrowseHeader';
import { DocumentGrid } from './DocumentGrid';
import { GridSkeleton } from './DocumentSkeleton';
import { EmptyDocumentsState } from './EmptyDocumentsState';
import { SubfolderList } from './SubfolderList';

function toFileCountText(count: number): string {
    return `${count} ${count === 1 ? 'file' : 'files'}`;
}

/** A folder counts its subfolders' files too, as the sidebar does, and says how many are further down: the page lists only its own. */
function toFolderSubtitle(folder: FolderWithChildren): string {
    const total = toTotalCount(folder);
    const below = total - toOwnCount(folder);

    return below > 0 ? `${toFileCountText(total)} · ${below} in subfolders` : toFileCountText(total);
}

/** A folder opens on what is in it: its subfolders first, then its own files as small tiles with their names under them. */
export function BrowseFolderView({ sectionId }: { sectionId: string }) {
    const section = useCurrentSection(sectionId);
    const { data, isLoading, error, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteDocuments({ folderId: sectionId });
    // A refused list is what says a folder is locked (a locked folder has no entry in the tree to say so).
    const { isLocked, unlock } = useLockedFolderPrompt(error);
    const documents = useMemo(() => data?.pages.flatMap((page) => page.items) ?? [], [data]);
    const showSkeleton = useDelayedFlag(isLoading, SKELETON_DELAY_MS);
    const subfolders = section?.children ?? [];
    const isEmpty = !isLoading && !error && documents.length === 0;
    // A locked folder's counts are all zero, so it gets no subtitle.
    const subtitle = section && !section.locked && !isLocked ? toFolderSubtitle(section) : null;

    return (
        <BrowseFrame documents={documents} total={firstPageTotal(data)}>
            <BrowseHeader section={section} isLocked={isLocked} subtitle={subtitle}>
                <FolderActions section={section} folderId={sectionId} isLoading={isLoading} />
            </BrowseHeader>

            {isLocked && <LockedFolderNotice onUnlock={unlock} />}

            {error && !isLocked && <LoadFailedBanner />}

            {!isLocked && <SubfolderList folders={subfolders} />}

            {isEmpty && subfolders.length === 0 && <EmptyDocumentsState isFolderView />}

            {!isLocked && !error && isLoading && (
                <div className={showSkeleton ? 'mt-4' : 'pointer-events-none mt-4 opacity-0'} aria-hidden={!showSkeleton}>
                    <GridSkeleton />
                </div>
            )}

            {!isLocked && !error && documents.length > 0 && (
                <div className="mt-4">
                    <DocumentGrid
                        documents={documents}
                        layout="named"
                        isMonthly={false}
                        fetchNextPage={fetchNextPage}
                        hasNextPage={hasNextPage && !isFetchingNextPage}
                    />
                    {isFetchingNextPage && (
                        <div className="mt-4 flex justify-center" data-testid="next-page-placeholder">
                            <div className="aspect-4/3 h-8 w-24 animate-pulse rounded-xl bg-muted" />
                        </div>
                    )}
                </div>
            )}
        </BrowseFrame>
    );
}
