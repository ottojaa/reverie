import { Button } from '@/components/ui/button';
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { MenuItems, type MenuEntry } from '@/components/ui/MenuItems';
import type { Document } from '@reverie/shared';
import { MoreHorizontal } from 'lucide-react';
import { createContext, useContext, useState, type ReactNode } from 'react';

import { DocumentMenuHostContext } from './documentMenuHostContext';
import { useDocumentActions, type DocumentActionsInteraction } from './useDocumentActions';

/** What the menu and its Rename dialog read of a document, so a search result can stand in for one. */
export type DocumentRef = Pick<Document, 'id' | 'original_filename'>;

const MenuEntriesContext = createContext<MenuEntry[]>([]);

interface DocumentActionsMenuProps {
    document: DocumentRef;
    interaction: DocumentActionsInteraction;
    /** Leaves right-click and long press alone, so that only a `DocumentActionsButton` inside opens the actions. */
    isButtonOnly?: boolean;
    /** The element a right-click opens the menu on. */
    children: ReactNode;
}

/**
 * The context menu of a document card or table row, with the Rename and Move dialogs it opens. Inside a
 * `DocumentMenuHost` the host's one menu serves the card, so this adds nothing around it.
 */
export function DocumentActionsMenu(props: DocumentActionsMenuProps) {
    const hasHost = useContext(DocumentMenuHostContext);

    if (hasHost) return props.children;

    return <OwnDocumentMenu {...props} />;
}

function OwnDocumentMenu({ document, interaction, isButtonOnly = false, children }: DocumentActionsMenuProps) {
    const { entries, dialogs } = useDocumentActions(document, interaction);

    return (
        <MenuEntriesContext.Provider value={entries}>
            <ContextMenu>
                <ContextMenuTrigger asChild disabled={isButtonOnly}>
                    {children}
                </ContextMenuTrigger>
                <ContextMenuContent>
                    <MenuItems entries={entries} Item={ContextMenuItem} Separator={ContextMenuSeparator} />
                </ContextMenuContent>
            </ContextMenu>

            {dialogs}
        </MenuEntriesContext.Provider>
    );
}

/** A "…" button opening the actions of the surrounding `DocumentActionsMenu` as a dropdown. */
export function DocumentActionsButton({ className }: { className?: string }) {
    const entries = useContext(MenuEntriesContext);
    const [isOpen, setIsOpen] = useState(false);

    return (
        <DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
            <DropdownMenuTrigger asChild>
                <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className={className}
                    aria-label="Document actions"
                    // A dropdown opens on pointer down, which would also catch a swipe that scrolls from here. A click opens this one.
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={() => setIsOpen(true)}
                >
                    <MoreHorizontal />
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
                <MenuItems entries={entries} Item={DropdownMenuItem} Separator={DropdownMenuSeparator} />
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
