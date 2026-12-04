import { useDocuments, useDocumentSummary, useInfiniteDocuments } from '@/lib/api';
import { toInfiniteDocumentsOptions } from '@/lib/api/documents';
import { useUser } from '@/lib/api/users';
import { useAuth } from '@/lib/auth';
import { LATEST_MEDIA_DOCUMENTS, PHOTO_COVERS, RECENT_DOCUMENTS, VIDEO_COVERS } from '@/lib/browse/library-queries';
import { librarySubtitle, storageUsedText } from '@/lib/browse/library-storage';
import { usePreview } from '@/lib/browse/dive/preview-context';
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

/** What the dashboard draws from: its lists, summary and the user. Data only, so the page and its preview both run it. */
export function useLibraryDashboardData() {
    const recent = useInfiniteDocuments(RECENT_DOCUMENTS);
    const summary = useDocumentSummary(null);
    const photos = useDocuments(PHOTO_COVERS);
    const videos = useDocuments(VIDEO_COVERS);
    const latest = useDocuments(LATEST_MEDIA_DOCUMENTS);
    const { user: authUser } = useAuth();
    const { data: userFromQuery } = useUser();
    const user = userFromQuery ?? authUser;
    const documents = useMemo(() => recent.data?.pages.flatMap((page) => page.items) ?? [], [recent.data]);
    const showSkeleton = useDelayedFlag(recent.isLoading, SKELETON_DELAY_MS);
    const isEmpty = !recent.isLoading && !recent.error && documents.length === 0;
    const hasMedia = latest.data ? latest.data.items.length > 0 : !latest.isError;

    return { recent, summary, photos, videos, latest, user, documents, showSkeleton, isEmpty, hasMedia };
}

export type LibraryDashboardData = ReturnType<typeof useLibraryDashboardData>;

/** The title block of the dashboard. */
export function LibraryDashboardHeader({ data, isMeasure }: { data: LibraryDashboardData; isMeasure?: boolean }) {
    const subtitle = data.summary.data ? librarySubtitle(data.summary.data) : null;

    return <BrowseHeader section={null} title="All Documents" subtitle={subtitle} isMeasure={isMeasure} />;
}

function noop() {}

/** What the dashboard shows under its header; in a preview it asks for no further pages. */
export function LibraryDashboardBody({ data }: { data: LibraryDashboardData }) {
    const { recent, summary, photos, videos, latest, user, documents, showSkeleton, isEmpty, hasMedia } = data;
    const isPreview = usePreview() !== null;
    const recentSource: StepSource = { kind: 'documents', options: toInfiniteDocumentsOptions(RECENT_DOCUMENTS) };

    return (
        <>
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
                                // A document opened from Recently added steps through that list; one opened from Latest photos and videos, through those tiles.
                                <StepList source={recentSource}>
                                    <RecentTable
                                        documents={documents}
                                        scope="library"
                                        showFolder
                                        density="compact"
                                        fetchNextPage={isPreview ? noop : recent.fetchNextPage}
                                        hasNextPage={!isPreview && recent.hasNextPage && !recent.isFetchingNextPage}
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
        </>
    );
}

/** The Library (All Documents) as a desktop dashboard: kind cards over Recently added, with the latest media and storage beside it. */
export function LibraryDashboard() {
    const data = useLibraryDashboardData();

    return (
        <BrowseFrame documents={data.documents} paging={toDocumentPaging(data.recent)} header={<LibraryDashboardHeader data={data} />}>
            <LibraryDashboardBody data={data} />
        </BrowseFrame>
    );
}
