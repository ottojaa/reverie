import { BrowseFrame } from '@/components/documents/BrowseFrame';
import { BrowseHeader } from '@/components/documents/BrowseHeader';
import { getColumnCount } from '@/components/documents/DocumentGrid';
import { DocumentCard } from '@/components/documents/DocumentCard';
import { FavouriteCell, FavouriteCells } from '@/components/favourites/FavouriteCells';
import { FavouriteFolderPill } from '@/components/favourites/FavouriteFolderPill';
import { FavouritesEmptyState } from '@/components/favourites/FavouritesEmptyState';
import { PrivateDocumentCard, PrivateFolderPill } from '@/components/favourites/PrivateFavourite';
import { useFolderActions } from '@/components/folderTree/useFolderActions';
import { useFavourites } from '@/lib/api/favourites';
import { isStub, toFavouriteKey } from '@/lib/favourites/cache.js';
import { findFolder } from '@/lib/folders/tree.js';
import { useSections } from '@/lib/sections';
import type { Document, Favourite } from '@reverie/shared';
import { useLayoutEffect, useMemo, useState } from 'react';

function toCountText(folders: number, files: number): string | null {
    const parts = [folders > 0 ? `${folders} ${folders === 1 ? 'folder' : 'folders'}` : null, files > 0 ? `${files} ${files === 1 ? 'file' : 'files'}` : null];

    return parts.filter((part) => part !== null).join(' · ') || null;
}

/** Cards per row for the grid's own width, counted as the library's grids do. */
function useGridColumns() {
    const [grid, setGrid] = useState<HTMLDivElement | null>(null);
    const [columns, setColumns] = useState(5);

    useLayoutEffect(() => {
        if (!grid) return;

        const update = () => setColumns(getColumnCount(grid.clientWidth));

        update();

        const observer = new ResizeObserver(update);

        observer.observe(grid);

        return () => observer.disconnect();
    }, [grid]);

    return { setGrid, columns };
}

function SectionHeading({ children }: { children: string }) {
    return <h2 className="mb-2.5 text-[15px] font-semibold">{children}</h2>;
}

function FolderPills({ folders }: { folders: Favourite[] }) {
    const { data: tree } = useSections();
    const actions = useFolderActions(undefined);

    if (folders.length === 0) return null;

    return (
        <section aria-label="Folders" className="mb-[22px] mt-5">
            <SectionHeading>Folders</SectionHeading>
            <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))' }}>
                <FavouriteCells>
                    {folders.map((favourite) => (
                        <FavouriteCell key={toFavouriteKey(favourite.type, favourite.id)}>
                            {favourite.folder ? (
                                <FavouriteFolderPill folder={favourite.folder} node={findFolder(tree ?? [], favourite.id)} actions={actions} />
                            ) : (
                                <PrivateFolderPill favourite={favourite} />
                            )}
                        </FavouriteCell>
                    ))}
                </FavouriteCells>
            </div>
        </section>
    );
}

function FileCards({ files, orderedIds }: { files: Favourite[]; orderedIds: string[] }) {
    const { setGrid, columns } = useGridColumns();

    if (files.length === 0) return null;

    return (
        <section aria-label="Files" className="mt-5">
            <SectionHeading>Files</SectionHeading>
            <div ref={setGrid} className="grid gap-4" style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}>
                <FavouriteCells>
                    {files.map((favourite) => (
                        <FavouriteCell key={toFavouriteKey(favourite.type, favourite.id)}>
                            {favourite.document ? (
                                <DocumentCard document={favourite.document} orderedIds={orderedIds} />
                            ) : (
                                <PrivateDocumentCard favourite={favourite} />
                            )}
                        </FavouriteCell>
                    ))}
                </FavouriteCells>
            </div>
        </section>
    );
}

/** What the phone and the desktop have starred: folders first, then files as the same cards as everywhere else. */
export function FavouritesPage() {
    const { data, isLoading, error } = useFavourites();
    // A star just set here has no payload until the refetch brings it; it is not drawn as a padlock in the meantime.
    const items = useMemo(() => (data ?? []).filter((favourite) => !isStub(favourite)), [data]);
    const folders = useMemo(() => items.filter((favourite) => favourite.type === 'folder'), [items]);
    const files = useMemo(() => items.filter((favourite) => favourite.type === 'document'), [items]);
    const documents = useMemo(() => files.flatMap((favourite): Document[] => (favourite.document ? [favourite.document] : [])), [files]);
    const orderedIds = useMemo(() => documents.map((document) => document.id), [documents]);
    const isEmpty = !isLoading && !error && items.length === 0;

    return (
        <BrowseFrame documents={documents}>
            <BrowseHeader section={null} title="Favourites" subtitle={isLoading ? null : toCountText(folders.length, files.length)} />
            {error && !data && (
                <div className="rounded-lg border border-destructive bg-destructive/10 p-4 text-destructive">Failed to load favourites. Please try again.</div>
            )}
            {isEmpty && <FavouritesEmptyState />}
            <FolderPills folders={folders} />
            <FileCards files={files} orderedIds={orderedIds} />
        </BrowseFrame>
    );
}
