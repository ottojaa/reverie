import { SimilarImagesDialog } from '@/components/document-viewer/SimilarImagesDialog';
import { Images } from 'lucide-react';
import { useState } from 'react';
import { ActionRow } from '../ActionRow';
import type { DocumentActionProps } from '../registry';

/** Find images that look like this one. A single image only. */
export function SimilarImagesAction({ documents }: DocumentActionProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [only] = documents;

    if (documents.length !== 1 || !only?.mime_type.startsWith('image/')) return null;

    return (
        <>
            <ActionRow icon={Images} label="Similar" onClick={() => setIsOpen(true)} />
            <SimilarImagesDialog documentId={only.id} open={isOpen} onOpenChange={setIsOpen} />
        </>
    );
}
