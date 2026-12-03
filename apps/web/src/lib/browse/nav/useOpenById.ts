import { useOpenDocument } from '@/lib/hooks/useOpenDocument';
import type { Document } from '@reverie/shared';

/** What Enter does on a list of documents: opens the one whose id is the item's key (a key no document has is ignored). */
export function useOpenById(documents: Document[]): (key: string) => void {
    const openDocument = useOpenDocument();

    return (key) => {
        const document = documents.find((candidate) => candidate.id === key);

        if (document) openDocument(document);
    };
}
