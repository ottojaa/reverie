import { LockedFolderNotice } from '@/components/folders/LockedFolderNotice';
import type { BrowseKind } from '@/lib/browse/browse-kinds';
import type { BrowseLayout } from '@/lib/browse/browse-layout';
import { layoutsFor } from '@/lib/browse/folder-layout';
import type { SwitchOrigins } from '@/lib/browse/grid-switch';
import type { FolderDive } from '@/lib/browse/dive/useDive';
import { usePreview } from '@/lib/browse/dive/preview-context';
import { toPageSubtitle } from '@/lib/folders/subtitle';
import type { Ref } from 'react';
import { LoadFailedBanner } from './BrowseFrame';
import { BrowseHeader, EditFolderButton, FolderProcessingBadge } from './BrowseHeader';
import { BrowseLayoutSwitch } from './BrowseLayoutSwitch';
import { CrossFade } from './CrossFade';
import { EmptyDocumentsState } from './EmptyDocumentsState';
import { FolderFiles } from './FolderFiles';
import { FolderTiles } from './FolderTiles';
import type { FolderPageData } from './useFolderPageData';
import { KindFilter } from './KindFilter';
import { SubfolderList } from './SubfolderList';
import { ZoomSlider } from './ZoomSlider';

interface HeaderProps {
    data: FolderPageData;
    kind: BrowseKind;
    titleRef?: Ref<HTMLDivElement>;
    onFilterChange(next: BrowseKind): void;
    onLayoutChange(next: BrowseLayout): void;
    /** Drawn only to take its height (a dive's preview): the same controls, so the right-hand side wraps where the live one does. */
    isMeasure?: boolean;
}

/** The folder page's header: title, then the filter, zoom, layout switch and the folder's own buttons. */
export function FolderPageHeader({ data, kind, titleRef, onFilterChange, onLayoutChange, isMeasure }: HeaderProps) {
    const { section, isLibrary, isLocked, summary, zoom, layout, folderId, isLoading } = data;

    return (
        <BrowseHeader
            section={section}
            title={isLibrary ? 'All Documents' : undefined}
            isLocked={isLocked}
            keepControlsBeside
            isMeasure={isMeasure}
            titleAction={section && <EditFolderButton section={section} />}
            titleRef={titleRef}
            subtitle={toPageSubtitle({ section, isLocked, summary: summary.data })}
        >
            {/* Leftmost of the right-aligned group, so its coming and going moves nothing. A measure header has none: it would only ask for the processing list. */}
            {folderId && !isMeasure && <FolderProcessingBadge folderId={folderId} visible={!isLoading} />}
            {!isLocked && (
                <>
                    <KindFilter kind={kind} summary={summary.data} onChange={onFilterChange} />
                    {zoom && <ZoomSlider zoom={zoom} />}
                    <BrowseLayoutSwitch layout={layout} layouts={layoutsFor(kind)} onChange={onLayoutChange} />
                </>
            )}
        </BrowseHeader>
    );
}

interface BodyProps {
    data: FolderPageData;
    kind: BrowseKind;
    /** How a tile opens its folder; none (a preview) makes the tiles plain links. */
    dive: FolderDive | undefined;
    foldersRef: Ref<HTMLElement>;
    onUnlock(): void;
    /** Where the pictures were before a layout switch, and whether the page has switched layout since it opened. */
    switchOrigins: SwitchOrigins | undefined;
    hasSwitched: boolean;
}

function noop() {}

/** What the folder page shows under its header: the notice, banner or empty state, else the subfolders over the files. */
export function FolderPageBody({ data, kind, dive, foldersRef, onUnlock, switchOrigins, hasSwitched }: BodyProps) {
    const { isLocked, error, isEmpty, isLibrary, layout, subfolders, documents } = data;
    // A preview is a picture: it asks the server for no further pages.
    const isPreview = usePreview() !== null;

    return (
        <>
            {isLocked && <LockedFolderNotice onUnlock={onUnlock} />}

            {error && !isLocked && <LoadFailedBanner />}

            {isEmpty && <EmptyDocumentsState isFolderView={!isLibrary} />}

            {!isLocked && !isEmpty && (
                <CrossFade id={layout === 'list' ? 'list' : 'grid'}>
                    {layout === 'list' ? (
                        <SubfolderList folders={subfolders} kind={kind} dive={dive} sectionRef={foldersRef} />
                    ) : (
                        <FolderTiles folders={subfolders} kind={kind} dive={dive} sectionRef={foldersRef} />
                    )}
                    {!error && (
                        <FolderFiles
                            kind={kind}
                            layout={layout}
                            documents={documents}
                            isLoading={data.isLoading}
                            showSkeleton={data.showSkeleton}
                            isFolderView={!isLibrary}
                            fetchNextPage={isPreview ? noop : data.fetchNextPage}
                            hasNextPage={!isPreview && data.hasNextPage}
                            isFetchingNextPage={data.isFetchingNextPage}
                            restoreScroll={!hasSwitched}
                            switchOrigins={switchOrigins}
                            zoom={data.zoom}
                        />
                    )}
                </CrossFade>
            )}
        </>
    );
}
