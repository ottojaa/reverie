import { findFolder } from '@/lib/folders/tree';
import { useSections } from '@/lib/sections';
import { useParams } from '@tanstack/react-router';
import { FOLDER_SECTIONS } from './registry';

/** Nothing selected inside a folder: the folder's own details. Draws nothing anywhere else. */
export function FolderDetails() {
    const { sectionId } = useParams({ strict: false }) as { sectionId?: string };
    const { data: tree = [] } = useSections();
    const folder = findFolder(tree, sectionId);

    if (!folder) return null;

    return (
        <div className="space-y-4 p-4">
            {FOLDER_SECTIONS.map((Section, index) => (
                <Section key={index} folder={folder} />
            ))}
        </div>
    );
}
