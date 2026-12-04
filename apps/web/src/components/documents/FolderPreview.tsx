import type { BrowseKind } from '@/lib/browse/browse-kinds';
import { toPageSubtitle } from '@/lib/folders/subtitle';
import { useRef } from 'react';
import { BrowseHeader } from './BrowseHeader';
import { FolderPageBody } from './FolderPageParts';
import { PreviewFrame } from './PreviewFrame';
import { useFolderPageData } from './useFolderPageData';

function noop() {}

/**
 * The folder page as a picture under a push: the same data and the same body as `FolderPage`, none of its behaviour (no
 * gestures, no navigation, no unlock prompt, no layout switching), and the header only drawn to take its height.
 */
export function FolderPreview({ sectionId, kind }: { sectionId: string | undefined; kind: BrowseKind }) {
    const data = useFolderPageData(sectionId, kind);
    const foldersRef = useRef<HTMLElement>(null);
    const { section, isLibrary, isLocked, summary } = data;

    return (
        <PreviewFrame
            header={
                <BrowseHeader
                    section={section}
                    title={isLibrary ? 'All Documents' : undefined}
                    isLocked={isLocked}
                    keepControlsBeside
                    isMeasure
                    subtitle={toPageSubtitle({ section, isLocked, summary: summary.data })}
                />
            }
        >
            <FolderPageBody data={data} kind={kind} dive={undefined} foldersRef={foldersRef} onUnlock={noop} switchOrigins={undefined} hasSwitched={false} />
        </PreviewFrame>
    );
}
