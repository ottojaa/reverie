import { addFilter } from '@reverie/shared';
import { useNavigate } from '@tanstack/react-router';
import { useCallback } from 'react';

/** Jump to search filtered by the clicked chip. Topics have no `topic:` filter, so they map to tags. */
export function useSearchBy() {
    const navigate = useNavigate();

    return useCallback(
        (key: 'category' | 'entity' | 'tag', value: string) =>
            navigate({
                to: '/search',
                search: { q: addFilter('', key, value), sort_by: 'relevance', sort_order: 'desc', view: undefined, folder_id: undefined },
            }),
        [navigate],
    );
}
