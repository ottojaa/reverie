import { Button } from '@/components/ui/button';
import { useDeleteDocuments } from '@/lib/api/documents';
import { buildDownloadUrl, buildFileUrl } from '@/lib/commonhelpers';
import { useConfirm } from '@/lib/confirm';
import { useSelection } from '@/lib/selection';
import { toDownloadName, type Document } from '@reverie/shared';
import { useLocation } from '@tanstack/react-router';
import { Download, FolderInput, Trash2, X } from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { useEffect, useState } from 'react';
import { MoveToFolderDialog } from './DocumentCard/MoveToFolderDialog';

export function SelectionBanner({ documents }: { documents: Document[] }) {
    const { pathname } = useLocation();
    const { selectedIds, clear } = useSelection();
    const confirm = useConfirm();
    const deleteDocuments = useDeleteDocuments();
    const count = selectedIds.size;
    // The selection as it was when Move to… was clicked: the Browse page clears the selection on any click that isn't
    // on a card (this button included), so reading selectedIds while the dialog is open would give nothing. The dialog
    // stays mounted so it can play its closing animation; `session` remounts it on each opening, so it starts with no
    // folder picked.
    const [move, setMove] = useState({ ids: [] as string[], open: false, session: 0 });

    const handleDownload = () => {
        const byId = new Map(documents.map((doc) => [doc.id, doc]));
        const targets = Array.from(selectedIds)
            .map((id) => byId.get(id))
            .filter((doc): doc is Document => doc != null);

        // Stagger the clicks so the browser doesn't collapse rapid downloads into just one.
        targets.forEach((doc, index) => {
            const fileUrl = buildFileUrl(doc.file_url);

            if (!fileUrl) return;

            window.setTimeout(() => {
                const a = window.document.createElement('a');
                a.href = buildDownloadUrl(fileUrl, toDownloadName(doc));
                a.rel = 'noopener';
                a.click();
            }, index * 300);
        });
    };

    const handleDelete = async () => {
        const confirmed = await confirm({
            title: count === 1 ? 'Move document to Trash?' : `Move ${count} documents to Trash?`,
            description:
                count === 1
                    ? 'The document moves to Trash. You can restore it there until it is purged.'
                    : 'The documents move to Trash. You can restore them there until they are purged.',
            confirmText: 'Move to Trash',
            cancelText: 'Cancel',
            variant: 'destructive',
        });

        if (!confirmed) return;

        const ids = Array.from(selectedIds);
        deleteDocuments.mutate(ids, {
            onSuccess: () => clear(),
        });
    };

    useEffect(() => {
        clear();
    }, [pathname]);

    return (
        <>
            <AnimatePresence>
                {count > 0 && (
                    <motion.div
                        data-no-box
                        initial={{ y: '100%', opacity: 0 }}
                        animate={{ y: 0, opacity: 1 }}
                        exit={{ y: '100%', opacity: 0 }}
                        transition={{ type: 'spring', stiffness: 320, damping: 30 }}
                        className="fixed inset-x-0 bottom-0 z-20 flex justify-center border-t border-border bg-card/95 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_24px_-4px_rgba(0,0,0,0.08)] backdrop-blur-sm dark:shadow-[0_-8px_24px_-4px_rgba(0,0,0,0.35)]"
                    >
                        <div className="flex w-full max-w-7xl items-center justify-between gap-4 px-4 pt-3">
                            <span className="text-sm font-medium text-primary">{count} selected</span>
                            <div className="flex items-center gap-2">
                                <Button variant="outline" size="sm" onClick={handleDownload} disabled={deleteDocuments.isPending}>
                                    <Download className="size-4" />
                                    Download
                                </Button>
                                <Button
                                    variant="outline"
                                    size="sm"
                                    onClick={() => setMove((prev) => ({ ids: Array.from(selectedIds), open: true, session: prev.session + 1 }))}
                                    disabled={deleteDocuments.isPending}
                                >
                                    <FolderInput className="size-4" />
                                    Move to…
                                </Button>
                                <Button variant="destructive" size="sm" onClick={handleDelete} disabled={deleteDocuments.isPending}>
                                    <Trash2 className="size-4" />
                                    Delete
                                </Button>
                                <Button variant="ghost" size="sm" onClick={clear} disabled={deleteDocuments.isPending}>
                                    <X className="size-4" />
                                    Clear
                                </Button>
                            </div>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
            <MoveToFolderDialog key={move.session} documentIds={move.ids} open={move.open} onOpenChange={(open) => setMove((prev) => ({ ...prev, open }))} />
        </>
    );
}
