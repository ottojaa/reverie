import { toInfiniteDocumentsOptions } from '@/lib/api/documents';
import { toKindSearch, type BrowseKind } from '@/lib/browse/browse-kinds';
import type { BrowseLayout } from '@/lib/browse/browse-layout';
import { toDocumentPaging } from '@/lib/browse/nav/paging';
import { usePageSwitch } from '@/lib/browse/usePageSwitch';
import { useDive } from '@/lib/browse/dive/useDive';
import { usePushTarget } from '@/lib/gestures/push';
import { useLockedFolderPrompt } from '@/lib/hooks/useLockedFolderPrompt';
import { StepList } from '@/lib/stepping/StepList';
import type { StepSource } from '@/lib/stepping/sources';
import { useNavigate } from '@tanstack/react-router';
import { useRef } from 'react';
import { BrowseFrame } from './BrowseFrame';
import { FolderPageBody, FolderPageHeader } from './FolderPageParts';
import { toFolderListOptions, useFolderPageData } from './useFolderPageData';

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
    const data = useFolderPageData(sectionId, kind);
    const { section, folderId, isLibrary, layout, setLayout, documents, error, fetchNextPage, hasNextPage } = data;
    const { unlock } = useLockedFolderPrompt(error);
    // Documents opened from this page step through this very list (same options, so the same cache entry).
    const stepSource: StepSource = { kind: 'documents', options: toInfiniteDocumentsOptions(toFolderListOptions(folderId, kind)) };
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
            header={<FolderPageHeader data={data} kind={kind} titleRef={titleRef} onFilterChange={handleFilterChange} onLayoutChange={handleLayoutChange} />}
        >
            <StepList source={stepSource}>
                <FolderPageBody
                    data={data}
                    kind={kind}
                    dive={dive.folder}
                    foldersRef={foldersRef}
                    onUnlock={unlock}
                    switchOrigins={pageSwitch.origins}
                    hasSwitched={pageSwitch.hasSwitched}
                />
            </StepList>
        </BrowseFrame>
    );
}
