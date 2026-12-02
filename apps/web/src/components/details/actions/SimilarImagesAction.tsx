import { SimilarImagesDialog } from '@/components/document-viewer/SimilarImagesDialog';
import { Button } from '@/components/ui/button';
import { Images } from 'lucide-react';
import { useState } from 'react';
import type { DocumentActionProps } from '../registry';

/** Find images that look like this one. A single image only. */
export function SimilarImagesAction({ documents }: DocumentActionProps) {
    const [isOpen, setIsOpen] = useState(false);
    const [only] = documents;

    if (documents.length !== 1 || !only?.mime_type.startsWith('image/')) return null;

    return (
        <>
            <Button type="button" variant="outline" size="sm" onClick={() => setIsOpen(true)}>
                <Images className="size-4" />
                Similar
            </Button>
            <SimilarImagesDialog documentId={only.id} open={isOpen} onOpenChange={setIsOpen} />
        </>
    );
}
