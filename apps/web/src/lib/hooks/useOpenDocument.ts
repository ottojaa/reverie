import type { Document } from '@reverie/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useCallback } from 'react';

/** Opens a document's page: from a double-click, Enter on a row, or the keyboard's ring. The document is cached first so the page paints at once. */
export function useOpenDocument() {
    const queryClient = useQueryClient();
    const navigate = useNavigate();

    return useCallback(
        (document: Document) => {
            queryClient.setQueryData(['document', document.id], document);
            queryClient.invalidateQueries({ queryKey: ['document', document.id] });
            navigate({ to: '/document/$id', params: { id: document.id } });
        },
        [queryClient, navigate],
    );
}
