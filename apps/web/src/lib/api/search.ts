import {
    FacetsResponseSchema,
    QuickFiltersResponseSchema,
    ReadResponseSchema,
    SearchHelpSchema,
    SearchResponseSchema,
    SimilarImagesResponseSchema,
    SuggestResponseSchema,
    type QuickFilter,
    type SearchFacets,
    type SearchHarderRequest,
    type SearchHelp,
    type SearchResponse,
    type SimilarImagesResponse,
    type SuggestionType,
} from '@reverie/shared';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { useAuth } from '../auth';
import { apiClient } from './client';

export interface SearchParams {
    q: string;
    /** Search only this folder and everything beneath it. */
    folder_id?: string;
    sort_by?: 'relevance' | 'uploaded' | 'date' | 'filename' | 'size';
    sort_order?: 'asc' | 'desc';
    limit?: number;
    offset?: number;
    include_facets?: boolean;
}

export const searchApi = {
    async search(params: SearchParams): Promise<SearchResponse> {
        const { data } = await apiClient.get('/search', { params });

        return SearchResponseSchema.parse(data);
    },

    /** A paid run: the server has a language model plan more searches from the words in `q`. */
    async searchHarder(request: Omit<SearchHarderRequest, 'today'>): Promise<SearchResponse> {
        const { data } = await apiClient.post('/search/harder', { ...request, today: toToday() });

        return SearchResponseSchema.parse(data);
    },

    async getSimilarImages(documentId: string, limit: number): Promise<SimilarImagesResponse> {
        const { data } = await apiClient.get(`/documents/${documentId}/similar-images`, { params: { limit } });

        return SimilarImagesResponseSchema.parse(data);
    },

    async getFacets(): Promise<SearchFacets> {
        const { data } = await apiClient.get('/search/facets', { params: { q: '' } });

        return FacetsResponseSchema.parse(data).facets;
    },

    async suggest(type: SuggestionType, q: string, limit = 10): Promise<string[]> {
        const { data } = await apiClient.get('/search/suggest', {
            params: { type, q, limit },
        });

        return SuggestResponseSchema.parse(data);
    },

    async getQuickFilters(): Promise<QuickFilter[]> {
        const { data } = await apiClient.get('/search/quick-filters');

        return QuickFiltersResponseSchema.parse(data);
    },

    async getHelp(): Promise<SearchHelp> {
        const { data } = await apiClient.get('/search/help');

        return SearchHelpSchema.parse(data);
    },
};

/** The user's own today, which relative dates are counted from. */
function toToday(): string {
    return format(new Date(), 'yyyy-MM-dd');
}

/**
 * `q` with the file type and date its words name added as filters, relative dates counted from the
 * user's own today. A failed read answers `q` as it is, so the search goes ahead on the words.
 */
export async function fetchReadQuery(q: string): Promise<string> {
    try {
        const { data } = await apiClient.get('/search/read', { params: { q, today: toToday() } });

        return ReadResponseSchema.parse(data).q;
    } catch {
        return q;
    }
}

const DEFAULT_PAGE_SIZE = 24;

/**
 * An empty cache entry under the search key, marking a search harder answer as current. Whatever invalidates
 * `['search']` marks it out of date too, whether or not the search page is open.
 */
export const SEARCH_HARDER_MARK_KEY = ['search', 'harder'];

export function useSearch(params: SearchParams, enabled = true) {
    const { isAuthenticated } = useAuth();

    return useQuery({
        queryKey: ['search', params],
        queryFn: () => searchApi.search(params),
        enabled: isAuthenticated && enabled,
        staleTime: 30_000,
    });
}

/** What identifies one infinite search: its params, with the page size filled in. */
export type InfiniteSearchParams = Omit<SearchParams, 'offset'> & { limit: number };

export function toInfiniteSearchParams(params: Omit<SearchParams, 'offset'>): InfiniteSearchParams {
    return { ...params, limit: params.limit ?? DEFAULT_PAGE_SIZE };
}

/** The key, fetch and paging of an infinite search, defined once for the results page and the document page's stepping. */
export function toInfiniteSearchQuery(params: InfiniteSearchParams) {
    return {
        queryKey: ['search', 'infinite', params] as const,
        queryFn: ({ pageParam }: { pageParam: number }) => searchApi.search({ ...params, offset: pageParam }),
        initialPageParam: 0,
        getNextPageParam: (lastPage: SearchResponse, _allPages: SearchResponse[], lastPageParam: number) => {
            const nextOffset = lastPageParam + params.limit;

            return nextOffset < lastPage.total ? nextOffset : undefined;
        },
    };
}

export function useInfiniteSearch(params: Omit<SearchParams, 'offset'>, enabled = true) {
    const { isAuthenticated } = useAuth();

    return useInfiniteQuery({
        ...toInfiniteSearchQuery(toInfiniteSearchParams(params)),
        enabled: isAuthenticated && enabled,
        staleTime: 30_000,
        // Keep previous results/facets visible while a pill click refetches — no flash to empty
        placeholderData: (prev) => prev,
    });
}

/** Full-corpus facet values for the filter panels — never narrowed by the active query. */
export function useSearchFacets() {
    const { isAuthenticated } = useAuth();

    return useQuery({
        queryKey: ['search', 'facets'],
        queryFn: () => searchApi.getFacets(),
        enabled: isAuthenticated,
        staleTime: 5 * 60_000,
    });
}

export function useSearchSuggestions(type: SuggestionType, q: string, limit = 8) {
    const { isAuthenticated } = useAuth();

    return useQuery({
        queryKey: ['search', 'suggestions', type, q, limit],
        queryFn: () => searchApi.suggest(type, q, limit),
        enabled: isAuthenticated && q.length >= 1,
        staleTime: 60_000,
    });
}

export function useQuickFilters() {
    const { isAuthenticated } = useAuth();

    return useQuery({
        queryKey: ['search', 'quick-filters'],
        queryFn: () => searchApi.getQuickFilters(),
        enabled: isAuthenticated,
        staleTime: 5 * 60_000,
    });
}

export function useSearchHelp() {
    const { isAuthenticated } = useAuth();

    return useQuery({
        queryKey: ['search', 'help'],
        queryFn: () => searchApi.getHelp(),
        enabled: isAuthenticated,
        staleTime: 10 * 60_000,
    });
}

/** The images that look most like `documentId`; only fetched while the caller wants them (`enabled`). */
export function useSimilarImages(documentId: string, limit: number, enabled: boolean) {
    const { isAuthenticated } = useAuth();

    return useQuery({
        queryKey: ['similar-images', documentId, limit],
        queryFn: () => searchApi.getSimilarImages(documentId, limit),
        enabled: isAuthenticated && enabled,
        staleTime: 60_000,
    });
}
