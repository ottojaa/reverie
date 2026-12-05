import type { MenuEntry } from '@/components/ui/MenuItems';
import { useFavouriteAction } from '@/lib/api/favourites';
import type { useDocumentInteraction } from '@/lib/hooks/useDocumentInteraction';
import { useConfirmedDelete } from '@/lib/hooks/useConfirmedDelete';
import { Download, FolderInput, Pencil, Star, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';

import type { DocumentRef } from './DocumentActionsMenu';
import { MoveToFolderDialog } from './MoveToFolderDialog';
import { RenameDialog } from './RenameDialog';

export type DocumentActionsInteraction = Pick<ReturnType<typeof useDocumentInteraction>, 'handleDownload' | 'targetIds'>;

/** The entries of a document's menu, and the Rename and Move dialogs they open (to be rendered next to the menu). */
export function useDocumentActions(document: DocumentRef, interaction: DocumentActionsInteraction): { entries: MenuEntry[]; dialogs: ReactNode } {
    const [renameOpen, setRenameOpen] = useState(false);
    // Noted when Move is chosen: a menu is outside the document list, so the click that picks an item also clears the selection.
    const [moveIds, setMoveIds] = useState<string[] | null>(null);
    // Like Move to…, it acts on the whole selection when this document is in it.
    const favourite = useFavouriteAction(interaction.targetIds.map((id) => ({ type: 'document', id })));
    const deleteWithConfirm = useConfirmedDelete();
    const entries: MenuEntry[] = [
        { label: 'Download', icon: Download, onSelect: interaction.handleDownload },
        { label: 'Rename', icon: Pencil, onSelect: () => setRenameOpen(true) },
        { label: 'Move to…', icon: FolderInput, onSelect: () => setMoveIds(interaction.targetIds) },
        { label: favourite.label, icon: Star, onSelect: favourite.toggle },
        { label: 'Delete', icon: Trash2, onSelect: () => deleteWithConfirm(interaction.targetIds), isDestructive: true },
    ];
    const dialogs = (
        <>
            {renameOpen && <RenameDialog document={document} open={renameOpen} onOpenChange={setRenameOpen} />}
            {moveIds && <MoveToFolderDialog documentIds={moveIds} open onOpenChange={(open) => !open && setMoveIds(null)} />}
        </>
    );

    return { entries, dialogs };
}
