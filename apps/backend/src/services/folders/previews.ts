import { FOLDER_PREVIEW_PICTURES, type FolderPreviewPicture } from '@reverie/shared';
import { sql } from 'kysely';
import { db } from '../../db/kysely.js';
import type { Folder } from '../../db/schema.js';
import { applyDocumentListFilters } from '../document-list-filters.js';
import type { FolderLocks } from '../folder-locks.js';
import type { StorageService } from '../storage.service.js';
import type { FolderTree } from './snapshot.js';

/**
 * The newest pictures (photos and videos with a rendered thumbnail) of each folder asked about and everything beneath
 * it, for the folder tiles. The privacy rule is held twice, so neither alone has to be right:
 *  - a folder lends pictures only when it is public, and a private folder below it, with everything under that, lends
 *    none (the ids the query is given);
 *  - the query itself leaves out every document in a private folder, open or locked, and every trashed one.
 */

type PictureRow = Awaited<ReturnType<typeof fetchRankedPictures>>[number];

/** The folders whose pictures a requested folder shows: none unless it is a live, public folder with no trashed folder above it. */
function toLendingFolderIds(tree: FolderTree<Folder>, locks: FolderLocks, id: string): string[] {
    const folder = tree.folder(id);

    if (!folder || folder.deleted_at !== null || locks.isPrivate(id)) return [];

    if (tree.ancestors(id).some((above) => above.deleted_at !== null)) return [];

    return tree
        .subtree(id)
        .filter((below) => !locks.isPrivate(below.id))
        .map((below) => below.id);
}

/** Each folder's newest pictures, FOLDER_PREVIEW_PICTURES at most, in one query. */
function fetchRankedPictures(userId: string, locks: FolderLocks, folderIds: string[]) {
    const ranked = applyDocumentListFilters(
        db
            .selectFrom('documents')
            .select(['folder_id', 'id', 'thumbnail_blurhash', 'thumbnail_paths', 'created_at'])
            .select(sql<number>`row_number() over (partition by folder_id order by created_at desc, id desc)`.as('rank')),
        { userId, privateFolderIds: locks.privateFolderIds, media: true },
    )
        .where('thumbnail_paths', 'is not', null)
        .where('folder_id', 'in', folderIds);

    return db.selectFrom(ranked.as('ranked')).selectAll().where('rank', '<=', FOLDER_PREVIEW_PICTURES).execute();
}

function byNewest(a: PictureRow, b: PictureRow): number {
    return b.created_at.getTime() - a.created_at.getTime() || b.id!.localeCompare(a.id!);
}

async function toPicture(storage: StorageService, row: PictureRow): Promise<FolderPreviewPicture> {
    // Only the small rendition is shown on a tile, so only it is signed (the query keeps rows that have thumbnails).
    const url = await storage.getFileUrl(row.thumbnail_paths!.sm);
    const blurhash = row.thumbnail_blurhash?.trim() ? row.thumbnail_blurhash : null;

    return { document_id: row.id!, thumbnail_blurhash: blurhash, thumbnail_url: url };
}

/** Every id asked about has an entry; an empty one for a folder that lends nothing, whatever the reason. */
export async function loadFolderPreviews(
    userId: string,
    tree: FolderTree<Folder>,
    locks: FolderLocks,
    storage: StorageService,
    ids: string[],
): Promise<Record<string, FolderPreviewPicture[]>> {
    const lending = new Map(ids.map((id) => [id, toLendingFolderIds(tree, locks, id)]));
    const folderIds = Array.from(new Set(Array.from(lending.values()).flat()));
    const rows = folderIds.length === 0 ? [] : await fetchRankedPictures(userId, locks, folderIds);
    const byFolder = new Map<string, PictureRow[]>();

    for (const row of rows) byFolder.set(row.folder_id!, [...(byFolder.get(row.folder_id!) ?? []), row]);

    const entries = await Promise.all(
        ids.map(async (id) => {
            const own = lending.get(id)!.flatMap((folderId) => byFolder.get(folderId) ?? []);
            const newest = own.sort(byNewest).slice(0, FOLDER_PREVIEW_PICTURES);

            return [id, await Promise.all(newest.map((row) => toPicture(storage, row)))] as const;
        }),
    );

    return Object.fromEntries(entries);
}
