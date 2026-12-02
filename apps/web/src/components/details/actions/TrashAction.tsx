import { useDeleteDocuments } from '@/lib/api/documents';
import { useConfirm } from '@/lib/confirm';
import { useSelection } from '@/lib/selection';
import { useNavigate } from '@tanstack/react-router';
import { Trash2 } from 'lucide-react';
import { ActionRow } from '../ActionRow';
import type { DocumentActionProps } from '../registry';

/** Move the documents to Trash after a confirmation. Leaves the viewer when it was the open document that went. */
export function TrashAction({ documents, source }: DocumentActionProps) {
    const confirm = useConfirm();
    const navigate = useNavigate();
    const { clear } = useSelection();
    const deleteDocuments = useDeleteDocuments();
    const count = documents.length;

    const handleTrash = async () => {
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

        deleteDocuments.mutate(
            documents.map((document) => document.id),
            {
                onSuccess: () => {
                    clear();

                    if (source === 'viewer') navigate({ to: '/browse', search: {} });
                },
            },
        );
    };

    return <ActionRow icon={Trash2} label="Trash" onClick={handleTrash} disabled={deleteDocuments.isPending} isDestructive />;
}
