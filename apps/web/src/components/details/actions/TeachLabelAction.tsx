import { TeachLabelDialog } from '@/components/taught-labels/TeachLabelDialog';
import { Tag } from 'lucide-react';
import { useState } from 'react';
import { ActionRow } from '../ActionRow';
import type { DocumentActionProps } from '../registry';

/** Teach a label from the images in view. One document offers it only when it is an image; a selection always does. */
export function TeachLabelAction({ documents }: DocumentActionProps) {
    const [isOpen, setIsOpen] = useState(false);
    // The ids when the dialog opened: the selection can change underneath an open dialog, and the label's examples must not.
    const [teachIds, setTeachIds] = useState<string[]>([]);
    const isOffered = documents.length > 1 || documents[0]?.mime_type.startsWith('image/');

    if (!isOffered) return null;

    return (
        <>
            <ActionRow
                icon={Tag}
                label="Teach label…"
                onClick={() => {
                    setTeachIds(documents.map((document) => document.id));
                    setIsOpen(true);
                }}
            />
            <TeachLabelDialog documentIds={teachIds} open={isOpen} onOpenChange={setIsOpen} />
        </>
    );
}
