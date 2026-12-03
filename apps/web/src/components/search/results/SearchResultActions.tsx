import { DocumentActionsMenu } from '@/components/documents/DocumentCard/DocumentActionsMenu';
import { documentsApi } from '@/lib/api/documents';
import { downloadDocument } from '@/lib/downloadDocument';
import { useConfirmedDelete } from '@/lib/hooks/useConfirmedDelete';
import type { DocumentSearchResult } from '@reverie/shared';
import { toast } from 'sonner';
import type { ReactNode } from 'react';

interface SearchResultActionsProps {
    result: DocumentSearchResult;
    /** The row or tile a right-click opens the menu on. */
    children: ReactNode;
}

/** The documents' right-click menu on a search result: the same entries and dialogs as on a card, for the one document. */
export function SearchResultActions({ result, children }: SearchResultActionsProps) {
    const deleteWithConfirm = useConfirmedDelete();

    // A result carries no file URL, so the signed one is fetched when Download is chosen.
    const handleDownload = async () => {
        try {
            downloadDocument(await documentsApi.get(result.document_id));
        } catch {
            toast.error('Failed to download document');
        }
    };

    const interaction = { handleDownload, handleDelete: () => deleteWithConfirm([result.document_id]), targetIds: [result.document_id] };

    return (
        <DocumentActionsMenu document={{ id: result.document_id, original_filename: result.filename }} interaction={interaction}>
            {children}
        </DocumentActionsMenu>
    );
}
