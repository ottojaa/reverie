import type { BrowseKind } from '@/lib/browse/browse-kinds';
import { useFolderPreviews } from '@/lib/folders/useFolderPreviews';
import type { FolderWithChildren } from '@reverie/shared';
import { FolderTile } from './FolderTile';

/** The folders directly inside the open one as picture tiles, wrapping, each a link that keeps the page's filter. */
export function FolderTiles({ folders, kind }: { folders: FolderWithChildren[]; kind: BrowseKind }) {
    const { previews, watch } = useFolderPreviews();

    if (folders.length === 0) return null;

    return (
        <section aria-label="Folders">
            <h2 className="mb-2.5 mt-5 text-lg font-semibold">Folders</h2>
            <div className="flex flex-wrap gap-3.5">
                {folders.map((folder) => (
                    <FolderTile key={folder.id} folder={folder} kind={kind} pictures={previews.get(folder.id)} watch={watch} />
                ))}
            </div>
        </section>
    );
}
