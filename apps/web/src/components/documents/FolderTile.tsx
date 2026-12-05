import { FavouriteStar } from '@/components/favourites/StarBadge';
import { ImageLoader } from '@/components/ui/image-loader';
import { SectionIcon } from '@/components/ui/SectionIcon';
import { buildFileUrl } from '@/lib/commonhelpers';
import { toTileView, isPreviewable } from '@/lib/folders/tile-view';
import { toFolderLockState } from '@/lib/folders/privacy.js';
import { toTotalCount } from '@/lib/folders/tree.js';
import { toKindSearch, type BrowseKind } from '@/lib/browse/browse-kinds';
import type { FolderDive } from '@/lib/browse/dive/useDive';
import { cn } from '@/lib/utils';
import type { FolderPreviewPicture, FolderWithChildren } from '@reverie/shared';
import { Link } from '@tanstack/react-router';
import { Folder, Lock, LockOpen } from 'lucide-react';
import { memo, useEffect, useRef } from 'react';

/** The width of a tile; the pictures are a 2 by 2 of it. */
export const FOLDER_TILE_WIDTH = 152;

interface FolderTileProps {
    folder: FolderWithChildren;
    /** The page's filter, kept on the folder it opens. */
    kind: BrowseKind;
    /** The folder's newest pictures; undefined while they are still being asked for. */
    pictures: readonly FolderPreviewPicture[] | undefined;
    /** Asks about this folder's pictures once its tile is near the visible area. */
    watch: (element: Element, folderId: string) => () => void;
    /** Opens the folder with a dive; without it the tile is a plain link. */
    dive?: FolderDive | undefined;
}

function toCountText(folder: FolderWithChildren): string {
    if (folder.locked) return 'Locked';

    const count = toTotalCount(folder);

    return `${count} ${count === 1 ? 'file' : 'files'}`;
}

/** How many pictures a folder has decides which cells of the 2 by 2 each takes, so a folder with one still fills its tile. */
function toCellClass(index: number, count: number): string {
    if (count === 1) return 'col-span-2 row-span-2';

    if (count === 2) return 'row-span-2';

    if (count === 3 && index === 0) return 'row-span-2';

    return '';
}

function PreviewPicture({ picture, className }: { picture: FolderPreviewPicture; className: string }) {
    const ref = useRef<HTMLDivElement>(null);

    return (
        <div data-picture-of={picture.document_id} className={cn('relative size-full overflow-hidden bg-muted', className)}>
            <ImageLoader
                ref={ref}
                hash={picture.thumbnail_blurhash ?? ''}
                url={buildFileUrl(picture.thumbnail_url) ?? ''}
                style={{ objectFit: 'cover', height: '100%', width: '100%' }}
            />
        </div>
    );
}

function TileCentre({ children }: { children: React.ReactNode }) {
    return <div className="col-span-2 row-span-2 flex items-center justify-center text-muted-foreground">{children}</div>;
}

/** The 2 by 2 of pictures, or what stands in for them: a padlock, the folder's icon, or the tile's own placeholder. */
function TilePictures({ folder, pictures }: { folder: FolderWithChildren; pictures: readonly FolderPreviewPicture[] | undefined }) {
    const view = toTileView(folder, pictures);

    if (view === 'padlock') {
        const Padlock = toFolderLockState(folder) === 'unlocked' ? LockOpen : Lock;

        return (
            <TileCentre>
                <Padlock className="size-7" aria-hidden />
            </TileCentre>
        );
    }

    if (view === 'folder') {
        return (
            <TileCentre>
                <Folder className="size-7" aria-hidden />
            </TileCentre>
        );
    }

    if (view === 'loading' || !pictures) return <div data-tile-loading className="col-span-2 row-span-2 animate-pulse bg-muted" />;

    return (
        <>
            {pictures.map((picture, index) => (
                <PreviewPicture key={picture.document_id} picture={picture} className={toCellClass(index, pictures.length)} />
            ))}
        </>
    );
}

/** A subfolder as a tile: its newest pictures in a 2 by 2, its name, and how many files it holds. A link to the folder. */
export const FolderTile = memo(function FolderTile({ folder, kind, pictures, watch, dive }: FolderTileProps) {
    const ref = useRef<HTMLAnchorElement>(null);
    const isLoadable = isPreviewable(folder);

    useEffect(() => {
        const element = ref.current;

        if (!element || !isLoadable) return;

        return watch(element, folder.id);
    }, [watch, folder.id, isLoadable]);

    return (
        <Link
            ref={ref}
            to="/browse/$sectionId"
            params={{ sectionId: folder.id }}
            search={toKindSearch(kind)}
            state={{ diveFrom: { kind } }}
            data-folder-id={folder.id}
            onClick={dive && ((event) => dive.open(folder, event))}
            onPointerEnter={dive && (() => dive.warm(folder))}
            onFocus={dive && (() => dive.warm(folder))}
            draggable={false}
            style={{ width: FOLDER_TILE_WIDTH }}
            className={cn(
                'group block shrink-0 rounded-[10px] text-sm outline-none transition-transform duration-150 motion-safe:hover:-translate-y-0.5',
                'focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background',
            )}
        >
            <div data-tile-pictures className="mb-[7px] grid h-[114px] grid-cols-2 grid-rows-2 gap-0.5 overflow-hidden rounded-[10px] bg-card shadow-sm">
                <TilePictures folder={folder} pictures={pictures} />
            </div>
            <div className="flex items-center gap-1.5">
                {folder.emoji && <SectionIcon value={folder.emoji} className="shrink-0 text-muted-foreground" />}
                <span className="min-w-0 flex-1 truncate font-medium" title={folder.name}>
                    {folder.name}
                </span>
                <FavouriteStar type="folder" id={folder.id} size="sm" />
            </div>
            <div className="text-xs text-muted-foreground">{toCountText(folder)}</div>
        </Link>
    );
});
