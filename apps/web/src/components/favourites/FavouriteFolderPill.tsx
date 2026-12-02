import { FolderContextMenu, type FolderRowActions } from '@/components/folderTree/FolderRowMenu';
import { SectionIcon } from '@/components/ui/SectionIcon';
import { toTotalCount } from '@/lib/folders/tree.js';
import type { FavouriteFolder, FolderWithChildren } from '@reverie/shared';
import { Link } from '@tanstack/react-router';
import { FavouriteStar } from './StarBadge';

interface FavouriteFolderPillProps {
    folder: FavouriteFolder;
    /** The same folder in the sidebar's tree: it has the file count and what the folder menu acts on. Null while the tree loads. */
    node: FolderWithChildren | null;
    actions: FolderRowActions;
}

/** A starred folder as the drawing has it: its icon, name and file count, the badge at the right end, a link to the folder. */
export function FavouriteFolderPill({ folder, node, actions }: FavouriteFolderPillProps) {
    const count = node ? toTotalCount(node) : null;
    const pill = (
        <Link
            to="/browse/$sectionId"
            params={{ sectionId: folder.id }}
            className="relative flex h-14 items-center gap-3 rounded-xl bg-card px-3.5 text-sm outline-none transition-colors hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-primary"
        >
            <SectionIcon value={folder.emoji || 'folder'} className="shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate font-medium" title={folder.name}>
                {folder.name}
            </span>
            {count !== null && (
                <span className="mr-[30px] shrink-0 text-xs tabular-nums text-muted-foreground">
                    {count} {count === 1 ? 'file' : 'files'}
                </span>
            )}
            <FavouriteStar type="folder" id={folder.id} className="absolute right-2 top-4" />
        </Link>
    );

    if (!node) return pill;

    return (
        <FolderContextMenu folder={node} actions={actions}>
            {pill}
        </FolderContextMenu>
    );
}
