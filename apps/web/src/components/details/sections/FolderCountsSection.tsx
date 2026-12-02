import { MetaCell } from '@/components/document-viewer/insights/MetaCell';
import { DetailsSection } from '../DetailsSection';
import type { FolderSectionProps } from '../registry';

/** How many photos, videos and files the folder holds, counting what is inside its subfolders. */
export function FolderCountsSection({ folder }: FolderSectionProps) {
    const { image, video, file } = folder.kind_counts;

    if (folder.locked) return null;

    return (
        <DetailsSection isRuled className="grid grid-cols-3 gap-x-6 gap-y-2.5 space-y-0">
            <MetaCell label="Photos" value={image.toLocaleString()} />
            <MetaCell label="Videos" value={video.toLocaleString()} />
            <MetaCell label="Files" value={file.toLocaleString()} />
        </DetailsSection>
    );
}
