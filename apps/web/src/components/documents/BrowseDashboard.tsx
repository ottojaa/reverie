import { useDocuments, useDocumentSummary, useInfiniteDocuments } from '@/lib/api';
import { useDelayedFlag } from '@/lib/hooks/useDelayedFlag';
import { useMemo } from 'react';
import { BrowseFrame, LoadFailedBanner, SKELETON_DELAY_MS } from './BrowseFrame';
import { BrowseHeader } from './BrowseHeader';
import { DocumentRowsSkeleton } from './DocumentSkeleton';
import { EmptyDocumentsState } from './EmptyDocumentsState';
import { KindCards } from './KindCards';
import { RecentTable } from './RecentTable';

const PHOTO_PREVIEWS = 6;
// A page folds into far fewer rows (a camera-roll batch is one), so a bigger first page is what fills the screen without a second request.
const RECENT_PAGE_SIZE = 50;

function toFileCountText(count: number): string {
    return `${count} ${count === 1 ? 'file' : 'files'}`;
}

/** Browse's front page, the whole library: a card per kind (each opens its own view) over a Recently added table. */
export function BrowseDashboard() {
    // Recently added leads: the others stand down while it has no documents to show.
    const recent = useInfiniteDocuments({ folderId: null, limit: RECENT_PAGE_SIZE });
    const summary = useDocumentSummary(null);
    const photos = useDocuments({ folderId: null, kind: 'image', limit: PHOTO_PREVIEWS, preview: true });
    const videos = useDocuments({ folderId: null, kind: 'video', limit: 1, preview: true });
    const documents = useMemo(() => recent.data?.pages.flatMap((page) => page.items) ?? [], [recent.data]);
    const showSkeleton = useDelayedFlag(recent.isLoading, SKELETON_DELAY_MS);
    const isEmpty = !recent.isLoading && !recent.error && documents.length === 0;
    const libraryCount = summary.data ? summary.data.image.count + summary.data.video.count + summary.data.file.count : null;
    const librarySubtitle = libraryCount === null ? null : toFileCountText(libraryCount);

    return (
        <BrowseFrame documents={documents}>
            <BrowseHeader section={null} subtitle={librarySubtitle} />

            {recent.error && <LoadFailedBanner />}

            {isEmpty && <EmptyDocumentsState isFolderView={false} />}

            {!recent.error && !isEmpty && (
                <>
                    {/* A failed summary leaves no cards rather than placeholders that pulse for good; the next invalidation retries it. */}
                    {!summary.isError && (
                        <KindCards summary={summary.data} photos={photos.data?.items ?? []} photoPreviewCount={PHOTO_PREVIEWS} video={videos.data?.items[0]} />
                    )}
                    <h2 className="mb-2 mt-5 text-sm font-semibold">Recently added</h2>
                    {recent.isLoading ? (
                        <div className={showSkeleton ? undefined : 'pointer-events-none opacity-0'} aria-hidden={!showSkeleton}>
                            <DocumentRowsSkeleton />
                        </div>
                    ) : (
                        <RecentTable
                            documents={documents}
                            scope="library"
                            showFolder
                            fetchNextPage={recent.fetchNextPage}
                            hasNextPage={recent.hasNextPage && !recent.isFetchingNextPage}
                        />
                    )}
                </>
            )}
        </BrowseFrame>
    );
}
