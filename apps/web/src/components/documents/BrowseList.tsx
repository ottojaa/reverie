import type { KindLayout } from '@/lib/browse/browse-layout';
import { emptyKindMessage } from '@/lib/browse/browse-kinds';
import type { Document, DocumentKind } from '@reverie/shared';
import { DocumentGrid } from './DocumentGrid';
import { DocumentRowsSkeleton, GridSkeleton } from './DocumentSkeleton';
import { DocumentTable } from './DocumentTable';

interface BrowseListProps {
    kind: DocumentKind;
    documents: Document[];
    isLoading: boolean;
    /** Loading has lasted long enough to be worth drawing placeholders (a fast load shows none). */
    showSkeleton: boolean;
    isFolderView: boolean;
    fetchNextPage: () => void;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    /** Open at the scroll position the router remembered; false once the layout was switched here. */
    restoreScroll: boolean;
    /** Tiles of one of the four kinds, or the table. */
    layout: KindLayout;
}

/** What a kind view shows: the grid (with month headers) in one of its layouts, or the table. */
export function BrowseList({
    kind,
    documents,
    isLoading,
    showSkeleton,
    isFolderView,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    restoreScroll,
    layout,
}: BrowseListProps) {
    if (isLoading) return <LoadingList isTable={layout === 'table'} showSkeleton={showSkeleton} />;

    if (documents.length === 0) {
        return <p className="py-16 text-center text-sm text-muted-foreground">{emptyKindMessage(kind, isFolderView)}</p>;
    }

    const canFetchMore = hasNextPage && !isFetchingNextPage;

    return (
        <>
            {layout === 'table' ? (
                <DocumentTable
                    documents={documents}
                    fetchNextPage={fetchNextPage}
                    hasNextPage={canFetchMore}
                    showFolder={!isFolderView}
                    restoreScroll={restoreScroll}
                />
            ) : (
                <DocumentGrid documents={documents} fetchNextPage={fetchNextPage} hasNextPage={canFetchMore} restoreScroll={restoreScroll} layout={layout} />
            )}
            {isFetchingNextPage && (
                <div className="mt-4 flex justify-center">
                    <div className="aspect-4/3 h-8 w-24 animate-pulse rounded-xl bg-muted" />
                </div>
            )}
        </>
    );
}

function LoadingList({ isTable, showSkeleton }: { isTable: boolean; showSkeleton: boolean }) {
    if (isTable) {
        return (
            <div className={showSkeleton ? undefined : 'pointer-events-none opacity-0'} aria-hidden={!showSkeleton}>
                <DocumentRowsSkeleton />
            </div>
        );
    }

    if (!showSkeleton) {
        return (
            <div className="pointer-events-none opacity-0" aria-hidden>
                <GridSkeleton />
            </div>
        );
    }

    return <GridSkeleton />;
}
