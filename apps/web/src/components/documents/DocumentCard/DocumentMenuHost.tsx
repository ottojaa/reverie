import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from '@/components/ui/context-menu';
import { MenuItems } from '@/components/ui/MenuItems';
import { downloadDocument } from '@/lib/downloadDocument';
import { useSelectionOptional } from '@/lib/selection';
import type { Document } from '@reverie/shared';
import { useCallback, useRef, useState, type PointerEvent, type MouseEvent, type ReactElement } from 'react';

import { DocumentMenuHostContext } from './documentMenuHostContext';
import { useDocumentActions } from './useDocumentActions';

/** A card or tile carries its document's id as the value of this attribute. */
const TILE_SELECTOR = '[data-document-card]';
const TILE_ATTRIBUTE = 'data-document-card';

/** The id of the card or tile an event happened on, or null for the space between them. */
function toTileId(target: EventTarget | null): string | null {
    if (!(target instanceof Element)) return null;

    return target.closest(TILE_SELECTOR)?.getAttribute(TILE_ATTRIBUTE) || null;
}

interface MenuTargetProps {
    /** The document the menu was opened on, as it was then; `getDocument` has the latest. */
    opened: Document;
    getDocument: (id: string) => Document | undefined;
}

/** The menu's entries and dialogs for one document. It acts on the whole selection when the document is in it, like a card's own menu. */
function MenuTarget({ opened, getDocument }: MenuTargetProps) {
    const selection = useSelectionOptional();
    const document = getDocument(opened.id) ?? opened;
    const targetIds = selection?.selectedIds.has(document.id) ? Array.from(selection.selectedIds) : [document.id];
    const { entries, dialogs } = useDocumentActions(document, { handleDownload: () => downloadDocument(document), targetIds });

    return (
        <>
            <ContextMenuContent>
                <MenuItems entries={entries} Item={ContextMenuItem} Separator={ContextMenuSeparator} />
            </ContextMenuContent>
            {dialogs}
        </>
    );
}

interface DocumentMenuHostProps {
    /** Every document the cards below show; the menu looks the pressed one up here. */
    documents: readonly Document[];
    /** The element holding all the cards (a right-click anywhere on it can open the menu). */
    children: ReactElement;
}

/**
 * One context menu for all the cards and tiles inside `children`, opened for the one that was pressed. A page of tiles
 * would otherwise mount a Radix menu, a favourites hook and two dialogs' worth of state per tile.
 */
export function DocumentMenuHost({ documents, children }: DocumentMenuHostProps) {
    const [isOpen, setIsOpen] = useState(false);
    // Kept after the menu closes: its content fades out, and the Rename or Move dialog it opened is still on screen.
    const [opened, setOpened] = useState<Document | null>(null);
    const documentsRef = useRef(documents);
    documentsRef.current = documents;
    // The tile the last right-click or touch press landed on. Radix opens the menu on its own timer for a touch press.
    const pressedId = useRef<string | null>(null);

    const getDocument = useCallback((id: string) => documentsRef.current.find((document) => document.id === id), []);

    const handleOpenChange = (open: boolean) => {
        if (!open) {
            setIsOpen(false);

            return;
        }

        const document = pressedId.current ? getDocument(pressedId.current) : undefined;

        if (!document) return;

        setOpened(document);
        setIsOpen(true);
    };

    const handlePointerDownCapture = (e: PointerEvent) => {
        pressedId.current = toTileId(e.target);
    };

    const handleContextMenuCapture = (e: MouseEvent) => {
        pressedId.current = toTileId(e.target);

        // Between the tiles the browser's own menu stays as it was: Radix, which always cancels the event, never hears of it.
        // The same stop hides the event from any handler above the grid; none listens for it today.
        if (!pressedId.current) e.stopPropagation();
    };

    return (
        <DocumentMenuHostContext.Provider value>
            <ContextMenu open={isOpen} onOpenChange={handleOpenChange}>
                <ContextMenuTrigger asChild onPointerDownCapture={handlePointerDownCapture} onContextMenuCapture={handleContextMenuCapture}>
                    {children}
                </ContextMenuTrigger>
                {opened && <MenuTarget key={opened.id} opened={opened} getDocument={getDocument} />}
            </ContextMenu>
        </DocumentMenuHostContext.Provider>
    );
}
