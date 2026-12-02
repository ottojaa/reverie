import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu';
import { Button } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { MenuItems, type MenuEntry } from '@/components/ui/MenuItems';
import { isInheritedPrivate } from '@/lib/folders/privacy.js';
import { cn } from '@/lib/utils';
import type { FolderWithChildren } from '@reverie/shared';
import { FolderPlus, Lock, LockOpen, MoreHorizontal, Pencil, Star, Trash2 } from 'lucide-react';
import { type ComponentProps, type ReactNode } from 'react';

export interface FolderRowActions {
    /** Left out where there is no way to create a folder (the Favourites view): the entry is not offered. */
    onNewFolder?: (parentId: string) => void;
    onEdit: (folder: FolderWithChildren) => void;
    onTogglePrivate: (folder: FolderWithChildren) => void;
    onDelete: (folder: FolderWithChildren) => void;
    isFavourite: (folder: FolderWithChildren) => boolean;
    onToggleFavourite: (folder: FolderWithChildren) => void;
}

function toFavouriteEntry(folder: FolderWithChildren, actions: FolderRowActions): MenuEntry {
    return {
        label: actions.isFavourite(folder) ? 'Remove from favourites' : 'Add to favourites',
        icon: Star,
        onSelect: () => actions.onToggleFavourite(folder),
    };
}

function toPrivateEntry(folder: FolderWithChildren, actions: FolderRowActions): MenuEntry {
    // A folder inside a private one cannot be made public on its own.
    if (isInheritedPrivate(folder)) return { label: 'Private (inherited)', icon: Lock };

    const onSelect = () => actions.onTogglePrivate(folder);

    return folder.is_private ? { label: 'Remove from private', icon: LockOpen, onSelect } : { label: 'Make private', icon: Lock, onSelect };
}

/** The row's actions, with the destructive one last. A locked folder cannot be added into. */
function toMenuEntries(folder: FolderWithChildren, actions: FolderRowActions): MenuEntry[] {
    const { onNewFolder } = actions;
    const newFolder = onNewFolder && { label: 'New folder inside', icon: FolderPlus, onSelect: () => onNewFolder(folder.id) };

    return [
        ...(folder.locked || !newFolder ? [] : [newFolder]),
        { label: 'Edit', icon: Pencil, onSelect: () => actions.onEdit(folder) },
        toPrivateEntry(folder, actions),
        toFavouriteEntry(folder, actions),
        { label: 'Delete', icon: Trash2, onSelect: () => actions.onDelete(folder), isDestructive: true },
    ];
}

function ActionsButton({ className, ...props }: ComponentProps<typeof Button>) {
    return (
        <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className={cn('size-auto shrink-0 rounded p-0.5 hover:bg-sidebar-accent hover:text-sidebar-foreground dark:hover:bg-sidebar-accent', className)}
            aria-label="Folder actions"
            {...props}
        >
            <MoreHorizontal className="size-4" />
        </Button>
    );
}

/** The "…" button of a touch screen, opening the row's actions as a dropdown. */
export function FolderActionsDropdown({ folder, actions }: { folder: FolderWithChildren; actions: FolderRowActions }) {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <ActionsButton />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <MenuItems entries={toMenuEntries(folder, actions)} Item={DropdownMenuItem} Separator={DropdownMenuSeparator} />
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

/** The "…" button shown on hover, which opens the row's context menu where it was clicked. */
export function FolderActionsHoverButton() {
    return (
        <ActionsButton
            className="opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100"
            onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                const { x, y, width, height } = e.currentTarget.getBoundingClientRect();
                // A keyboard "click" has no pointer position, so the menu opens on the button.
                const position = e.detail === 0 ? { clientX: x + width / 2, clientY: y + height / 2 } : { clientX: e.clientX, clientY: e.clientY };
                e.currentTarget.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, ...position }));
            }}
        />
    );
}

/** Right-click menu around a row. */
export function FolderContextMenu({ folder, actions, children }: { folder: FolderWithChildren; actions: FolderRowActions; children: ReactNode }) {
    return (
        <ContextMenu>
            <ContextMenuTrigger asChild>{children}</ContextMenuTrigger>
            <ContextMenuContent>
                <MenuItems entries={toMenuEntries(folder, actions)} Item={ContextMenuItem} Separator={ContextMenuSeparator} />
            </ContextMenuContent>
        </ContextMenu>
    );
}
