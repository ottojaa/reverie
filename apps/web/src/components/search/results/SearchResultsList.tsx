import { Skeleton } from '@/components/ui/skeleton';
import type { SearchResultView, SearchSortBy } from '@/routes/search';
import type { SearchHit } from '@reverie/shared';
import { Loader2 } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CollectionResultItem } from '../CollectionResultItem';
import { SearchResultItem } from '../SearchResultItem';
import { PhotoResultGrid } from './PhotoResultGrid';
import { SearchResultActions } from './SearchResultActions';
import { toBuckets } from './resultBuckets';

const SKELETON_DELAY_MS = 200;
const EASE = [0.22, 1, 0.36, 1] as const;

interface SearchResultsListProps {
    results: SearchHit[];
    view: SearchResultView;
    sortBy: SearchSortBy;
    isLoading: boolean;
    hasNextPage: boolean;
    isFetchingNextPage: boolean;
    fetchNextPage: () => void;
    onOpenDocument: (id: string) => void;
    onOpenCollection: (id: string) => void;
    onFolderClick: (folderId: string) => void;
}

/** One list row with its staggered entrance. A document's row also opens the documents' right-click menu; a folder's does not. */
function ResultRow({ hit, index, children }: { hit: SearchHit; index: number; children: ReactNode }) {
    const row = (
        <motion.div
            data-document-id={hit.result_type === 'document' ? hit.document_id : undefined}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(index * 0.04, 0.3), duration: 0.2, ease: EASE }}
        >
            {children}
        </motion.div>
    );

    if (hit.result_type === 'collection') return row;

    return <SearchResultActions result={hit}>{row}</SearchResultActions>;
}

function ListRowSkeleton() {
    return (
        <div className="flex items-start gap-3 rounded-lg px-3 py-2.5">
            <Skeleton className="size-12 shrink-0 rounded-md" />
            <div className="min-w-0 flex-1 space-y-2">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-full max-w-sm" />
                <Skeleton className="h-3 w-32" />
            </div>
            <Skeleton className="h-3 w-16 shrink-0" />
        </div>
    );
}

function GridTileSkeleton() {
    return <Skeleton className="aspect-square rounded-lg" />;
}

function ResultsSkeleton({ view, visible }: { view: SearchResultView; visible: boolean }) {
    const wrapper = visible ? '' : 'pointer-events-none opacity-0';

    if (view === 'grid') {
        return (
            <div className={`grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 ${wrapper}`} aria-hidden={!visible}>
                {Array.from({ length: 10 }).map((_, i) => (
                    <GridTileSkeleton key={i} />
                ))}
            </div>
        );
    }

    return (
        <div className={`space-y-0.5 ${wrapper}`} aria-hidden={!visible}>
            {Array.from({ length: 8 }).map((_, i) => (
                <ListRowSkeleton key={i} />
            ))}
        </div>
    );
}

/** The scrolling result surface: list/grid views, date-bucket headers, staggered entrance, infinite scroll. */
export function SearchResultsList({
    results,
    view,
    sortBy,
    isLoading,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    onOpenDocument,
    onOpenCollection,
    onFolderClick,
}: SearchResultsListProps) {
    const observerRef = useRef<HTMLDivElement>(null);
    const [showSkeleton, setShowSkeleton] = useState(false);

    useEffect(() => {
        if (!isLoading) {
            setShowSkeleton(false);

            return;
        }

        const t = setTimeout(() => setShowSkeleton(true), SKELETON_DELAY_MS);

        return () => clearTimeout(t);
    }, [isLoading]);

    useEffect(() => {
        if (!observerRef.current || !hasNextPage) return;

        const observer = new IntersectionObserver(
            (entries) => {
                if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
                    fetchNextPage();
                }
            },
            { rootMargin: '200px' },
        );

        observer.observe(observerRef.current);

        return () => observer.disconnect();
    }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

    const buckets = useMemo(() => toBuckets(results, sortBy), [results, sortBy]);

    if (isLoading) return <ResultsSkeleton view={view} visible={showSkeleton} />;

    if (results.length === 0) return null;

    return (
        <>
            <AnimatePresence mode="wait" initial={false}>
                <motion.div
                    key={view}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15, ease: EASE }}
                    className="space-y-4"
                >
                    {buckets.map((bucket) => (
                        <div key={bucket.label ?? 'all'}>
                            {bucket.label && (
                                <div className="px-3 pb-1.5 pt-2 text-[10px] font-medium uppercase tracking-wider text-muted-foreground/70">{bucket.label}</div>
                            )}

                            {view === 'grid' ? (
                                <PhotoResultGrid
                                    results={bucket.items.map((item) => item.hit)}
                                    onOpenDocument={onOpenDocument}
                                    onOpenCollection={onOpenCollection}
                                />
                            ) : (
                                <div className="space-y-0.5">
                                    {bucket.items.map(({ hit, index }) => (
                                        <ResultRow key={hit.result_type === 'collection' ? `col-${hit.id}` : `doc-${hit.document_id}`} hit={hit} index={index}>
                                            {hit.result_type === 'collection' ? (
                                                <CollectionResultItem result={hit} onClick={() => onOpenCollection(hit.id)} />
                                            ) : (
                                                <SearchResultItem result={hit} onClick={() => onOpenDocument(hit.document_id)} onFolderClick={onFolderClick} />
                                            )}
                                        </ResultRow>
                                    ))}
                                </div>
                            )}
                        </div>
                    ))}
                </motion.div>
            </AnimatePresence>

            {hasNextPage && (
                <div ref={observerRef} className="flex justify-center py-6">
                    {isFetchingNextPage && <Loader2 className="size-5 animate-spin text-muted-foreground" />}
                </div>
            )}
        </>
    );
}
