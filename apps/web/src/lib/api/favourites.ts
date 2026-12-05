import { FavouriteListResponseSchema, type Favourite, type FavouriteListResponse, type FavouriteType } from '@reverie/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useContext } from 'react';
import { toast } from 'sonner';
import { useAuth } from '../auth';
import { FavouriteKeysContext, type FavouriteKeys } from '../favourites/keys-context.js';
import { applyFavouriteChange, pickChanges, runLimited, toFavouriteKey, toKeySet, type FavouriteTarget } from '../favourites/cache.js';
import { apiClient, getApiErrorMessage } from './client';

/** A selection of a few hundred documents must not become a few hundred requests at once. */
const MAX_PARALLEL_PUTS = 6;

export const favouritesApi = {
    async list(): Promise<FavouriteListResponse> {
        const { data } = await apiClient.get('/favourites');

        return FavouriteListResponseSchema.parse(data);
    },

    async set(type: FavouriteType, id: string, isFavourite: boolean): Promise<void> {
        await apiClient.put(`/favourites/${type}/${id}`, { is_favourite: isFavourite });
    },
};

export const FAVOURITES_QUERY_KEY = ['favourites'] as const;

// One Set per response, shared by every card that reads it: a card re-renders only when the list really changed.
const keySets = new WeakMap<FavouriteListResponse, ReadonlySet<string>>();

function selectKeys(data: FavouriteListResponse): ReadonlySet<string> {
    const known = keySets.get(data);

    if (known) return known;

    const keys = toKeySet(data.items);

    keySets.set(data, keys);

    return keys;
}

const EMPTY_KEYS: ReadonlySet<string> = new Set();

/**
 * Never stale on its own, so the many cards, rows and menus that read it do not each refetch when they mount. It is
 * refetched on every focus (however soon the last fetch was), so a star set on the phone shows after a refocus, and
 * whenever something that changes what it lists settles: the star mutation, and delete, rename, move and restore.
 */
function useFavouritesQuery<T>(select: (data: FavouriteListResponse) => T, refetchOnMount: boolean | 'always' = true) {
    const { isAuthenticated } = useAuth();

    return useQuery({
        queryKey: FAVOURITES_QUERY_KEY,
        queryFn: () => favouritesApi.list(),
        enabled: isAuthenticated,
        staleTime: Infinity,
        refetchOnWindowFocus: 'always',
        refetchOnMount,
        select,
    });
}

/** The favourites list for the Favourites view: newest-starred first. Opening the view always fetches it afresh. */
export function useFavourites() {
    return useFavouritesQuery(selectItems, 'always');
}

function selectItems(data: FavouriteListResponse): Favourite[] {
    return data.items;
}

/** The one query observer behind `FavouriteKeysProvider`: which items are starred, and whether the list has loaded yet. */
export function useFavouriteKeysQuery(): FavouriteKeys {
    const { data, isSuccess } = useFavouritesQuery(selectKeys);

    return { keys: data ?? EMPTY_KEYS, isLoaded: isSuccess };
}

/** Which items are starred, and whether the list has loaded yet (a badge pops only for a star made after that). */
export function useFavouriteKeys(): FavouriteKeys {
    return useContext(FavouriteKeysContext);
}

export function useIsFavourite(type: FavouriteType, id: string): boolean {
    return useFavouriteKeys().keys.has(toFavouriteKey(type, id));
}

interface SetFavouritesInput {
    targets: FavouriteTarget[];
    isFavourite: boolean;
}

function toFailureMessage(failures: unknown[], count: number): string {
    if (failures.length === 1) return getApiErrorMessage(failures[0], 'Could not update favourites');

    return 'Could not update favourites: ' + failures.length + ' of ' + count + ' failed';
}

/**
 * Star or un-star items, optimistically: the cached list changes at once and is restored if a request fails. When some of
 * several fail the whole list is restored and the refetch brings the successful stars back, so those flicker off and on.
 */
export function useSetFavourites() {
    const queryClient = useQueryClient();

    const mutation = useMutation({
        mutationFn: async ({ targets, isFavourite }: SetFavouritesInput) => {
            const results = await runLimited(targets, MAX_PARALLEL_PUTS, (target) => favouritesApi.set(target.type, target.id, isFavourite));
            const failures = results.flatMap((result) => (result.status === 'rejected' ? [result.reason as unknown] : []));

            if (failures.length > 0) throw new Error(toFailureMessage(failures, targets.length));
        },
        onMutate: async ({ targets, isFavourite }) => {
            await queryClient.cancelQueries({ queryKey: FAVOURITES_QUERY_KEY });

            const snapshot = queryClient.getQueryData<FavouriteListResponse>(FAVOURITES_QUERY_KEY);

            queryClient.setQueryData<FavouriteListResponse>(FAVOURITES_QUERY_KEY, (old) => ({
                items: applyFavouriteChange(old?.items ?? [], targets, isFavourite),
            }));

            return { snapshot };
        },
        onError: (error, _input, context) => {
            queryClient.setQueryData(FAVOURITES_QUERY_KEY, context?.snapshot);
            toast.error(error.message);
        },
        onSettled: () => queryClient.invalidateQueries({ queryKey: FAVOURITES_QUERY_KEY }),
    });

    const { mutate } = mutation;

    return useCallback(
        (targets: FavouriteTarget[], isFavourite: boolean) => {
            const items = queryClient.getQueryData<FavouriteListResponse>(FAVOURITES_QUERY_KEY)?.items ?? [];
            const changes = pickChanges(items, targets, isFavourite);

            if (changes.length === 0) return;

            mutate({ targets: changes, isFavourite });
        },
        [mutate, queryClient],
    );
}

export interface FavouriteAction {
    /** What the menu entry says and does: it removes only when every target is starred. */
    label: 'Add to favourites' | 'Remove from favourites';
    isStarred: boolean;
    toggle: () => void;
}

/** The right-click entry for `targets`: acts on all of them, like "Move to…". */
export function useFavouriteAction(targets: FavouriteTarget[]): FavouriteAction {
    const { keys } = useFavouriteKeys();
    const setFavourites = useSetFavourites();
    const isStarred = targets.length > 0 && targets.every((target) => keys.has(toFavouriteKey(target.type, target.id)));

    return {
        label: isStarred ? 'Remove from favourites' : 'Add to favourites',
        isStarred,
        toggle: () => setFavourites(targets, !isStarred),
    };
}
