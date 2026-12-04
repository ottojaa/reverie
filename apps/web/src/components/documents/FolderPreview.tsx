import type { BrowseKind } from '@/lib/browse/browse-kinds';
import { useRef } from 'react';
import { FolderPageBody, FolderPageHeader } from './FolderPageParts';
import { PreviewFrame } from './PreviewFrame';
import { useFolderPageData } from './useFolderPageData';

function noop() {}

/**
 * The folder page as a picture under a push: the same data and the same body as `FolderPage`, none of its behaviour (no
 * gestures, no navigation, no unlock prompt, no layout switching), and the header only drawn to take its height.
 */
export function FolderPreview({ sectionId, kind }: { sectionId: string | undefined; kind: BrowseKind }) {
    // A picture is not kept up to date: the summary (the header's counts) is cached before a preview is drawn, and its refetch
    // while the live page mounts would re-render every tile for nothing.
    const data = useFolderPageData(sectionId, kind, { isSummaryWatched: false });
    const foldersRef = useRef<HTMLElement>(null);

    return (
        <PreviewFrame header={<FolderPageHeader data={data} kind={kind} onFilterChange={noop} onLayoutChange={noop} isMeasure />}>
            <FolderPageBody data={data} kind={kind} dive={undefined} foldersRef={foldersRef} onUnlock={noop} switchOrigins={undefined} hasSwitched={false} />
        </PreviewFrame>
    );
}
