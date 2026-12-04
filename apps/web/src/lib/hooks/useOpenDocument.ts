import { isCoarsePointer } from '@/lib/stepping/pointer';
import type { StepSource } from '@/lib/stepping/sources';
import { useStepListContext } from '@/lib/stepping/StepList';
import type { Document } from '@reverie/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useNavigate, useRouter } from '@tanstack/react-router';
import { useCallback } from 'react';

/**
 * Opens a document's page: from a double-click, Enter on a row, or the keyboard's ring. Given a document it is cached first so the
 * page paints at once; given only an id the page loads it. Inside a `StepList`, on a pointer that is not touch, the page is told
 * which list it came from so ←/→ can step through it.
 */
export function useOpenDocument() {
    return useOpenDocumentFrom(useStepListContext()?.source ?? null);
}

/** `useOpenDocument` for a page that draws its list itself and so is not inside the `StepList` it names: `source` is that list. */
export function useOpenDocumentFrom(source: StepSource | null) {
    const queryClient = useQueryClient();
    const navigate = useNavigate();
    const router = useRouter();

    return useCallback(
        (target: Document | string) => {
            const id = typeof target === 'string' ? target : target.id;

            if (typeof target !== 'string') {
                queryClient.setQueryData(['document', id], target);
                queryClient.invalidateQueries({ queryKey: ['document', id] });
            }

            // Read now, not subscribed to: the list entry the click happens on is the one Back returns to.
            const { pathname, state } = router.state.location;
            const entry = state.__TSR_key;
            const isOpenAlready = pathname === `/document/${id}` && state.stepFrom?.opened === id;
            const steps = source !== null && entry !== undefined && !isCoarsePointer();

            // A double-click opens twice, the second time on the page the first one opened. The router turns a second open with the very
            // same state into a replace (as it does when no list is involved); a state naming the document page as the list would not be.
            const stepFrom = isOpenAlready ? state.stepFrom : steps ? { source, entry, opened: id } : undefined;

            navigate({ to: '/document/$id', params: { id }, ...(stepFrom && { state: { stepFrom } }) });
        },
        [queryClient, navigate, router, source],
    );
}
