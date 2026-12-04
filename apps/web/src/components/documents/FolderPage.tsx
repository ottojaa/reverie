import { LockedFolderNotice } from '@/components/folders/LockedFolderNotice';
import { useDocumentSummary, useInfiniteDocuments } from '@/lib/api';
import { toInfiniteDocumentsOptions } from '@/lib/api/documents';
import { toKindSearch, type BrowseKind } from '@/lib/browse/browse-kinds';
import type { BrowseLayout } from '@/lib/browse/browse-layout';
import { FOLDER_PAGE_SIZE, shownLayout, layoutsFor, toDocumentKind } from '@/lib/browse/folder-layout';
import { toDocumentPaging } from '@/lib/browse/nav/paging';
import { useBrowseLayout } from '@/lib/browse/useBrowseLayout';
import { usePageSwitch } from '@/lib/browse/usePageSwitch';
import { useZoom } from '@/lib/browse/zoom/useZoom';
import { useDive } from '@/lib/browse/dive/useDive';
import { usePushTarget } from '@/lib/gestures/push';
import { toPageSubtitle } from '@/lib/folders/subtitle';
import { useDelayedFlag } from '@/lib/hooks/useDelayedFlag';
import { useLockedFolderPrompt } from '@/lib/hooks/useLockedFolderPrompt';
import { useCurrentSection, useSections } from '@/lib/sections';
import { StepList } from '@/lib/stepping/StepList';
import type { StepSource } from '@/lib/stepping/sources';
import { useNavigate } from '@tanstack/react-router';
import { useMemo, useRef } from 'react';
import { BrowseFrame, LoadFailedBanner, SKELETON_DELAY_MS } from './BrowseFrame';
import { BrowseHeader, EditFolderButton, FolderProcessingBadge } from './BrowseHeader';
import { BrowseLayoutSwitch } from './BrowseLayoutSwitch';
import { CrossFade } from './CrossFade';
import { EmptyDocumentsState } from './EmptyDocumentsState';
import { FolderFiles } from './FolderFiles';
import { FolderTiles } from './FolderTiles';
import { KindFilter } from './KindFilter';
import { ZoomSlider } from './ZoomSlider';
import { SubfolderList } from './SubfolderList';

interface FolderPageProps {
    /** The folder; none is the whole library. */
    sectionId?: string | undefined;
    kind: BrowseKind;
}

/**
 * The desktop page of a folder, or with a filter set of the whole library: its subfolders (picture tiles, or rows in
 * List) over its own files, narrowed by the All / Photos / Videos / Files filter and drawn in the chosen layout.
 */
export function FolderPage({ sectionId, kind }: FolderPageProps) {
    const section = useCurrentSection(sectionId);
    const { data: tree } = useSections();
    const folderId = sectionId ?? null;
    const isLibrary = folderId === null;
    const [stored, setLayout] = useBrowseLayout();
    const layout = shownLayout(stored, kind);
    const listOptions = { folderId, kind: toDocumentKind(kind), limit: FOLDER_PAGE_SIZE };
    const { data, error, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteDocuments(listOptions);
    // Documents opened from this page step through this very list (same options, so the same cache entry).
    const stepSource: StepSource = { kind: 'documents', options: toInfiniteDocumentsOptions(listOptions) };
    const zoom = useZoom(layout);
    const { isLocked, unlock } = useLockedFolderPrompt(error);
    const summary = useDocumentSummary(folderId, !isLocked);
    // Memoized: a new array on every render (each selection click) would rebuild every row below.
    const documents = useMemo(() => data?.pages.flatMap((page) => page.items) ?? [], [data]);
    const showSkeleton = useDelayedFlag(isLoading, SKELETON_DELAY_MS);
    const subfolders = (isLibrary ? tree : section?.children) ?? [];
    const isEmpty = !isLoading && !error && documents.length === 0 && kind === 'all' && subfolders.length === 0;
    const navigate = useNavigate();
    const pageSwitch = usePageSwitch();
    const dive = useDive({ section: isLibrary ? null : section, kind });
    const foldersRef = useRef<HTMLElement>(null);
    const titleRef = useRef<HTMLDivElement>(null);

    usePushTarget(foldersRef, dive.foldersPush);
    usePushTarget(titleRef, dive.titlePush);

    // Between two picture layouts the pictures glide; any switch with List in it swaps the sections and cross-fades.
    const handleLayoutChange = (next: BrowseLayout) => {
        if (next === layout) return;

        pageSwitch.begin(next !== 'list' && layout !== 'list');
        setLayout(next);
    };

    const handleFilterChange = (next: BrowseKind) => {
        if (next === kind) return;

        pageSwitch.begin(false);
        // `state: true` keeps how the folder was opened (a dive), which up and the back button read.
        void navigate({ to: '.', search: toKindSearch(next, isLibrary), replace: true, state: true });
    };

    return (
        <BrowseFrame
            documents={documents}
            paging={toDocumentPaging({ hasNextPage, fetchNextPage })}
            header={
                <BrowseHeader
                    section={section}
                    title={isLibrary ? 'All Documents' : undefined}
                    isLocked={isLocked}
                    keepControlsBeside
                    titleAction={section && <EditFolderButton section={section} />}
                    titleRef={titleRef}
                    subtitle={toPageSubtitle({ section, isLocked, summary: summary.data })}
                >
                    {/* Leftmost of the right-aligned group, so its coming and going moves nothing. */}
                    {sectionId && <FolderProcessingBadge folderId={sectionId} visible={!isLoading} />}
                    {!isLocked && (
                        <>
                            <KindFilter kind={kind} summary={summary.data} onChange={handleFilterChange} />
                            {zoom && <ZoomSlider zoom={zoom} />}
                            <BrowseLayoutSwitch layout={layout} layouts={layoutsFor(kind)} onChange={handleLayoutChange} />
                        </>
                    )}
                </BrowseHeader>
            }
        >
            <StepList source={stepSource}>
                {isLocked && <LockedFolderNotice onUnlock={unlock} />}

                {error && !isLocked && <LoadFailedBanner />}

                {isEmpty && <EmptyDocumentsState isFolderView={!isLibrary} />}

                {!isLocked && !isEmpty && (
                    <CrossFade id={layout === 'list' ? 'list' : 'grid'}>
                        {layout === 'list' ? (
                            <SubfolderList folders={subfolders} kind={kind} dive={dive.folder} sectionRef={foldersRef} />
                        ) : (
                            <FolderTiles folders={subfolders} kind={kind} dive={dive.folder} sectionRef={foldersRef} />
                        )}
                        {!error && (
                            <FolderFiles
                                kind={kind}
                                layout={layout}
                                documents={documents}
                                isLoading={isLoading}
                                showSkeleton={showSkeleton}
                                isFolderView={!isLibrary}
                                fetchNextPage={fetchNextPage}
                                hasNextPage={hasNextPage}
                                isFetchingNextPage={isFetchingNextPage}
                                restoreScroll={!pageSwitch.hasSwitched}
                                switchOrigins={pageSwitch.origins}
                                zoom={zoom}
                            />
                        )}
                    </CrossFade>
                )}
            </StepList>
        </BrowseFrame>
    );
}
