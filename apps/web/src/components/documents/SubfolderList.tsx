import { FavouriteStar } from '@/components/favourites/StarBadge';
import { FolderPadlock } from '@/components/folders/FolderPadlock';
import { SectionIcon } from '@/components/ui/SectionIcon';
import { toKindSearch, type BrowseKind } from '@/lib/browse/browse-kinds';
import type { FolderDive } from '@/lib/browse/dive/useDive';
import { toTotalCount } from '@/lib/folders/tree.js';
import type { FolderWithChildren } from '@reverie/shared';
import { Link } from '@tanstack/react-router';
import type { Ref } from 'react';

/**
 * The folders directly inside the open one, each a link to its own page. A locked one asks to be unlocked there.
 * With a `kind` the link keeps that filter, as the folder tiles do; without one (the touch dashboard) it carries none.
 * With `dive` (the desktop folder page) a click opens the folder with a dive and the rows take a push over the section.
 */
export function SubfolderList({
    folders,
    kind = 'all',
    dive,
    sectionRef,
}: {
    folders: FolderWithChildren[];
    kind?: BrowseKind;
    dive?: FolderDive;
    sectionRef?: Ref<HTMLElement>;
}) {
    if (folders.length === 0) return null;

    return (
        <section ref={sectionRef} aria-label="Folders">
            <h2 className="mb-2.5 mt-5 text-lg font-semibold">Folders</h2>
            <ul className="divide-y divide-border/40 overflow-hidden rounded-lg border border-border/50">
                {folders.map((folder) => (
                    <li key={folder.id}>
                        <SubfolderRow folder={folder} kind={kind} dive={dive} />
                    </li>
                ))}
            </ul>
        </section>
    );
}

function SubfolderRow({ folder, kind, dive }: { folder: FolderWithChildren; kind: BrowseKind; dive: FolderDive | undefined }) {
    const count = toTotalCount(folder);

    return (
        <Link
            to="/browse/$sectionId"
            params={{ sectionId: folder.id }}
            search={toKindSearch(kind)}
            // On every row, a preview's too: a dive going up looks its row up on the parent page it is coming back to.
            data-folder-id={folder.id}
            {...(dive && {
                state: { diveFrom: { kind } },
                onClick: (event) => dive.open(folder, event),
                onPointerEnter: () => dive.warm(folder),
                onFocus: () => dive.warm(folder),
            })}
            className="flex items-center gap-3 px-3 py-2.5 text-sm outline-none transition-colors hover:bg-secondary/60 focus-visible:bg-secondary"
        >
            <SectionIcon value={folder.emoji || 'folder'} className="shrink-0 text-muted-foreground" />
            <span className="min-w-0 flex-1 truncate" title={folder.name}>
                {folder.name}
            </span>
            {!folder.locked && (
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                    {count} {count === 1 ? 'file' : 'files'}
                </span>
            )}
            <FolderPadlock folder={folder} />
            <FavouriteStar type="folder" id={folder.id} size="sm" />
        </Link>
    );
}
