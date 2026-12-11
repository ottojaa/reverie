import type { BrowseKind } from '@/lib/browse/browse-kinds';
import { emptyKindMessage, filesHeading } from '@/lib/browse/browse-kinds';
import type { BrowseLayout } from '@/lib/browse/browse-layout';
import { useColumnCount } from '@/lib/browse/column-count';
import type { SwitchOrigins } from '@/lib/browse/grid-switch';
import type { Document } from '@reverie/shared';
import type { Zoom } from '@/lib/browse/zoom/useZoom';
import { usePreview } from '@/lib/browse/dive/preview-context';
import { PinchCardsBridge, usePinchZoom } from '@/lib/browse/zoom/pinch/usePinchZoom';
import { useRef } from 'react';
import { CrossFade } from './CrossFade';
import { DocumentGrid } from './DocumentGrid';
import { DocumentRowsSkeleton, DocumentSkeleton } from './DocumentSkeleton';
import { DocumentTable } from './DocumentTable';
import { ZoomStage } from './ZoomStage';

interface FolderFilesProps {
    kind: BrowseKind;
    layout: BrowseLayout;
    documents: Document[];
    isLoading: boolean;
    /** Loading has lasted long enough to be worth drawing placeholders (a fast load shows none). */
    showSkeleton: boolean;
    isFolderView: boolean;
    fetchNextPage: () => void;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    /** Open at the scroll position the router remembered; false once the layout or filter was switched here. */
    restoreScroll: boolean;
    /** Set while the layout is being switched: where each picture was before. */
    switchOrigins: SwitchOrigins | undefined;
    /** Columns, gap and card look in Cards and Justified; in Cards a pinch or Cmd + scroll over the files zooms it. */
    zoom: Zoom | undefined;
}

/** The folder's own files of the chosen kind under their heading, drawn in the chosen layout. A change of filter fades. */
export function FolderFiles(props: FolderFilesProps) {
    const { kind, documents, isLoading, isFolderView } = props;
    const isNothing = !isLoading && documents.length === 0;
    const sectionRef = useRef<HTMLElement>(null);
    const { zoom, layout } = props;
    // A preview is a picture: a gesture over it is the live page's.
    const isPreview = usePreview() !== null;
    // Cards zoom with the fingers; Justified has no pinch for now, so there the gesture does nothing.
    const pinchMode = !zoom || isPreview ? null : layout === 'cards' ? 'zoom' : 'off';
    const pinchCards = usePinchZoom({ sectionRef, mode: pinchMode, zoom, documents });

    // With every kind shown, an empty folder says nothing here: its subfolders (or the empty state) are the page.
    if (isNothing && kind === 'all') return null;

    return (
        <section ref={sectionRef} aria-label={filesHeading(kind)}>
            {pinchMode === 'zoom' && <PinchCardsBridge into={pinchCards} />}
            <h2 className="mb-2.5 mt-[26px] text-lg font-semibold">{filesHeading(kind)}</h2>
            <CrossFade id={kind}>
                {isNothing && kind !== 'all' ? (
                    <p className="py-12 text-center text-sm text-muted-foreground">{emptyKindMessage(kind, isFolderView)}</p>
                ) : (
                    <Files {...props} />
                )}
            </CrossFade>
        </section>
    );
}

function Files({
    kind,
    layout,
    documents,
    isLoading,
    showSkeleton,
    isFolderView,
    fetchNextPage,
    hasNextPage,
    isFetchingNextPage,
    restoreScroll,
    switchOrigins,
    zoom,
}: FolderFilesProps) {
    if (isLoading) return <LoadingFiles layout={layout} showSkeleton={showSkeleton} zoom={zoom} />;

    const canFetchMore = hasNextPage && !isFetchingNextPage;

    return (
        <>
            {layout === 'list' ? (
                <DocumentTable
                    key="list"
                    documents={documents}
                    fetchNextPage={fetchNextPage}
                    hasNextPage={canFetchMore}
                    showFolder={!isFolderView}
                    restoreScroll={restoreScroll}
                    density="compact"
                    leading="by-kind"
                    cacheKey={`folder-page:${kind}`}
                />
            ) : (
                <ZoomStage step={zoom?.columns}>
                    <DocumentGrid
                        key={layout}
                        documents={documents}
                        fetchNextPage={fetchNextPage}
                        hasNextPage={canFetchMore}
                        restoreScroll={restoreScroll}
                        layout={layout}
                        switchOrigins={switchOrigins}
                        zoom={zoom}
                    />
                </ZoomStage>
            )}
            {isFetchingNextPage && (
                <div className="mt-4 flex justify-center">
                    <div className="aspect-4/3 h-8 w-24 animate-pulse rounded-xl bg-muted" />
                </div>
            )}
        </>
    );
}

function LoadingFiles({ layout, showSkeleton, zoom }: { layout: BrowseLayout; showSkeleton: boolean; zoom: Zoom | undefined }) {
    if (layout === 'list') {
        return (
            <div className={showSkeleton ? undefined : 'pointer-events-none opacity-0'} aria-hidden={!showSkeleton}>
                <DocumentRowsSkeleton compact />
            </div>
        );
    }

    return <CardsSkeleton showSkeleton={showSkeleton} zoom={zoom} />;
}

/** Ten card placeholders in as many columns as the grid will have: the zoom's, or counted by the grid's own width, as DocumentGrid does. */
function CardsSkeleton({ showSkeleton, zoom }: { showSkeleton: boolean; zoom: Zoom | undefined }) {
    const gridRef = useRef<HTMLDivElement>(null);
    const { columns: columnsByWidth } = useColumnCount(gridRef);
    const columns = zoom?.columns ?? columnsByWidth;

    return (
        <div ref={gridRef} className="grid gap-4" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, ...(zoom ? { gap: zoom.gap } : {}) }}>
            {Array.from({ length: 10 }).map((_, i) =>
                showSkeleton ? (
                    <DocumentSkeleton key={i} />
                ) : (
                    <div key={i} className="pointer-events-none opacity-0" aria-hidden>
                        <DocumentSkeleton />
                    </div>
                ),
            )}
        </div>
    );
}
