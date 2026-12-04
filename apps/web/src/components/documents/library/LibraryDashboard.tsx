import { useDocuments, useDocumentSummary, useInfiniteDocuments } from '@/lib/api';
import { toInfiniteDocumentsOptions } from '@/lib/api/documents';
import { useUser } from '@/lib/api/users';
import { useAuth } from '@/lib/auth';
import { librarySubtitle, storageUsedText } from '@/lib/browse/library-storage';
import { toDocumentPaging } from '@/lib/browse/nav/paging';
import { useDelayedFlag } from '@/lib/hooks/useDelayedFlag';
import { StepList } from '@/lib/stepping/StepList';
import type { StepSource } from '@/lib/stepping/sources';
import { useMemo, type ReactNode } from 'react';
import { BrowseFrame, LoadFailedBanner, SKELETON_DELAY_MS } from '../BrowseFrame';
import { BrowseHeader } from '../BrowseHeader';
import { DocumentRowsSkeleton } from '../DocumentSkeleton';
import { EmptyDocumentsState } from '../EmptyDocumentsState';
import { RecentTable } from '../RecentTable';
import { LatestMedia } from './LatestMedia';
import { LibraryKindCards } from './LibraryKindCards';
import { StorageCard } from './StorageCard';

const COVERS = 3;
const LATEST_MEDIA = 9;
// One file a row, so a first page this size fills a desktop screen without a second request.
const RECENT_PAGE_SIZE = 50;

/**
 * The page's width from which the right column sits beside the list: the list keeps 640px (what its table needs) beside
 * the column's 336px and the 20px between them. Narrower, the column is hidden.
 */
const BESIDE_LIST = '@min-[996px]:grid-cols-[minmax(0,1fr)_336px]';

/** Narrower than that the panels are hidden: under the endlessly paged list they would never be reached. */
const RIGHT_COLUMN = 'hidden content-start items-start gap-5 @min-[996px]:grid @min-[996px]:grid-cols-1';

function SectionHeading({ children }: { children: ReactNode }) {
    return <h2 className="mb-2 flex items-baseline gap-2.5 text-[15px] font-semibold">{children}</h2>;
}

/** The Library (All Documents) as a desktop dashboard: kind cards over Recently added, with the latest media and storage beside it. */
export function LibraryDashboard() {
    const recentOptions = { folderId: null, limit: RECENT_PAGE_SIZE };
    const recent = useInfiniteDocuments(recentOptions);
    // A document opened from Recently added steps through that list; one opened from Latest photos and videos, through those tiles.
    const recentSource: StepSource = { kind: 'documents', options: toInfiniteDocumentsOptions(recentOptions) };
    const summary = useDocumentSummary(null);
    const photos = useDocuments({ kind: 'image', limit: COVERS, preview: true });
    const videos = useDocuments({ kind: 'video', limit: COVERS, preview: true });
    const latest = useDocuments({ media: true, limit: LATEST_MEDIA });
    const { user: authUser } = useAuth();
    const { data: userFromQuery } = useUser();
    const user = userFromQuery ?? authUser;
    const documents = useMemo(() => recent.data?.pages.flatMap((page) => page.items) ?? [], [recent.data]);
    const showSkeleton = useDelayedFlag(recent.isLoading, SKELETON_DELAY_MS);
    const isEmpty = !recent.isLoading && !recent.error && documents.length === 0;
    const hasMedia = latest.data ? latest.data.items.length > 0 : !latest.isError;

    return (
        <BrowseFrame
            documents={documents}
            paging={toDocumentPaging(recent)}
            header={<BrowseHeader section={null} title="All Documents" subtitle={summary.data ? librarySubtitle(summary.data) : null} />}
        >
            {recent.error && <LoadFailedBanner />}

            {isEmpty && <EmptyDocumentsState isFolderView={false} />}

            {!recent.error && !isEmpty && (
                // A container query, not a viewport one: what matters is the page's width beside the sidebar.
                <div className="@container mt-5.5">
                    {/* A failed summary leaves no cards rather than placeholders that pulse for good; the next invalidation retries it. */}
                    {!summary.isError && <LibraryKindCards summary={summary.data} photos={photos.data?.items ?? []} videos={videos.data?.items ?? []} />}
                    <div className={`mt-5 grid grid-cols-1 gap-x-5 gap-y-5 ${BESIDE_LIST}`}>
                        <section className="min-w-0">
                            <SectionHeading>Recently added</SectionHeading>
                            {recent.isLoading ? (
                                <div className={showSkeleton ? undefined : 'pointer-events-none opacity-0'} aria-hidden={!showSkeleton}>
                                    <DocumentRowsSkeleton compact />
                                </div>
                            ) : (
                                <StepList source={recentSource}>
                                    <RecentTable
                                        documents={documents}
                                        scope="library"
                                        showFolder
                                        density="compact"
                                        fetchNextPage={recent.fetchNextPage}
                                        hasNextPage={recent.hasNextPage && !recent.isFetchingNextPage}
                                    />
                                </StepList>
                            )}
                        </section>
                        <aside className={`min-w-0 ${RIGHT_COLUMN}`}>
                            {hasMedia && (
                                <section>
                                    <SectionHeading>Latest photos and videos</SectionHeading>
                                    <LatestMedia documents={latest.data?.items} />
                                </section>
                            )}
                            {summary.data && (
                                <section>
                                    <SectionHeading>
                                        Storage
                                        {user && (
                                            <span className="text-[13px] font-normal text-muted-foreground">
                                                {storageUsedText(user.storage_used_bytes, user.storage_quota_bytes)}
                                            </span>
                                        )}
                                    </SectionHeading>
                                    <StorageCard summary={summary.data} />
                                </section>
                            )}
                        </aside>
                    </div>
                </div>
            )}
        </BrowseFrame>
    );
}
