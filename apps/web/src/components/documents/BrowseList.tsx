import type { BrowseLayout } from '@/lib/browse/browse-layout';
import { emptyKindMessage } from '@/lib/browse/browse-kinds';
import type { SwitchOrigins } from '@/lib/browse/grid-switch';
import type { Document, DocumentKind } from '@reverie/shared';
import { useLayoutEffect, useRef, useState } from 'react';
import { DocumentGrid, getColumnCount } from './DocumentGrid';
import { DocumentRowsSkeleton, DocumentSkeleton } from './DocumentSkeleton';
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
    /** How Photos and Videos draw their pictures. */
    layout: BrowseLayout;
    /** Set while the layout is being switched: where each picture was before. */
    switchOrigins: SwitchOrigins | undefined;
}

/** What a kind view shows: the grid (Photos and Videos) or the Files table. */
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
    switchOrigins,
}: BrowseListProps) {
    if (isLoading) return <LoadingList kind={kind} showSkeleton={showSkeleton} />;

    if (documents.length === 0) {
        return <p className="py-16 text-center text-sm text-muted-foreground">{emptyKindMessage(kind, isFolderView)}</p>;
    }

    const canFetchMore = hasNextPage && !isFetchingNextPage;

    return (
        <>
            {kind === 'file' ? (
                <DocumentTable
                    documents={documents}
                    fetchNextPage={fetchNextPage}
                    hasNextPage={canFetchMore}
                    showFolder={!isFolderView}
                    restoreScroll={restoreScroll}
                />
            ) : (
                <DocumentGrid
                    documents={documents}
                    fetchNextPage={fetchNextPage}
                    hasNextPage={canFetchMore}
                    restoreScroll={restoreScroll}
                    layout={layout}
                    switchOrigins={switchOrigins}
                />
            )}
            {isFetchingNextPage && (
                <div className="mt-4 flex justify-center">
                    <div className="aspect-4/3 h-8 w-24 animate-pulse rounded-xl bg-muted" />
                </div>
            )}
        </>
    );
}

function LoadingList({ kind, showSkeleton }: { kind: DocumentKind; showSkeleton: boolean }) {
    if (kind === 'file') {
        return (
            <div className={showSkeleton ? undefined : 'pointer-events-none opacity-0'} aria-hidden={!showSkeleton}>
                <DocumentRowsSkeleton />
            </div>
        );
    }

    return <CardsSkeleton showSkeleton={showSkeleton} />;
}

/** Ten card placeholders in as many columns as the grid will have: it counts them by its own width, as DocumentGrid does. */
function CardsSkeleton({ showSkeleton }: { showSkeleton: boolean }) {
    const gridRef = useRef<HTMLDivElement>(null);
    const [columns, setColumns] = useState(1);

    useLayoutEffect(() => {
        const grid = gridRef.current;

        if (!grid) return;

        const update = () => setColumns(getColumnCount(grid.clientWidth));

        update();

        const observer = new ResizeObserver(update);

        observer.observe(grid);

        return () => observer.disconnect();
    }, []);

    return (
        <div ref={gridRef} className="grid gap-4" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
            {Array.from({ length: 10 }).map((_, i) =>
                showSkeleton ? (
                    <DocumentSkeleton key={i} />
                ) : (
                    <div key={i} className="opacity-0 pointer-events-none" aria-hidden>
                        <DocumentSkeleton />
                    </div>
                ),
            )}
        </div>
    );
}
