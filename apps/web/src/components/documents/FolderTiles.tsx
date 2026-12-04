import type { BrowseKind } from '@/lib/browse/browse-kinds';
import { useFolderPreviews } from '@/lib/folders/useFolderPreviews';
import type { FolderWithChildren } from '@reverie/shared';
import type { FolderDive } from '@/lib/browse/dive/useDive';
import type { Ref } from 'react';
import { FolderTile } from './FolderTile';

interface FolderTilesProps {
    folders: FolderWithChildren[];
    kind: BrowseKind;
    /** How a tile opens its folder (with a dive); without it a tile is a plain link. */
    dive?: FolderDive;
    /** The section, for a push over it to act on. */
    sectionRef?: Ref<HTMLElement>;
}

/** The folders directly inside the open one as picture tiles, wrapping, each a link that keeps the page's filter. */
export function FolderTiles({ folders, kind, dive, sectionRef }: FolderTilesProps) {
    const { previews, watch } = useFolderPreviews();

    if (folders.length === 0) return null;

    return (
        <section ref={sectionRef} aria-label="Folders">
            <h2 className="mb-2.5 mt-5 text-lg font-semibold">Folders</h2>
            <div className="flex flex-wrap gap-3.5">
                {folders.map((folder) => (
                    <FolderTile key={folder.id} folder={folder} kind={kind} pictures={previews.get(folder.id)} watch={watch} dive={dive} />
                ))}
            </div>
        </section>
    );
}
