import { vi } from 'vitest';

/**
 * `@/lib/api/favourites` for a test that mounts a card, row or tile without a query client: nothing is starred.
 * Use it as `vi.mock('@/lib/api/favourites', async () => (await import('../../testing/favourites')).noFavourites)`.
 */
export const noFavourites = {
    useFavouriteKeys: () => ({ keys: new Set<string>(), isLoaded: true }),
    useIsFavourite: () => false,
    useSetFavourites: () => vi.fn(),
    useFavouriteAction: () => ({ label: 'Add to favourites', isStarred: false, toggle: vi.fn() }),
};
