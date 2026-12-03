import type { FolderPreviewPicture, FolderWithChildren } from '@reverie/shared';

/** What a folder's tile draws where its pictures go. */
export type TileView = 'padlock' | 'pictures' | 'folder' | 'loading';

type TileFolder = Pick<FolderWithChildren, 'lock_id'>;

/**
 * A private folder, open or locked, is a padlock and is never asked about: its pictures never show on a tile (`lock_id`
 * names the outermost private folder, so it is set for exactly the private ones). Otherwise the tile waits for its
 * answer, then shows the pictures, or the folder's own icon when there are none.
 */
export function toTileView(folder: TileFolder, pictures: readonly FolderPreviewPicture[] | undefined): TileView {
    if (folder.lock_id !== null) return 'padlock';

    if (pictures === undefined) return 'loading';

    return pictures.length > 0 ? 'pictures' : 'folder';
}

/** Whether a tile's pictures are worth asking the server for. */
export function isPreviewable(folder: TileFolder): boolean {
    return folder.lock_id === null;
}
