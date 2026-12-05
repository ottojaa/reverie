import { useFavouriteKeysQuery } from '@/lib/api/favourites';
import { FavouriteKeysContext } from '@/lib/favourites/keys-context';
import { useMemo, type ReactNode } from 'react';

/**
 * Reads the favourites list once for the whole app. A page of sixteen columns has well over a hundred stars and menus that
 * need to know what is starred; one query observer here costs far less than one per tile.
 */
export function FavouriteKeysProvider({ children }: { children: ReactNode }) {
    const { keys, isLoaded } = useFavouriteKeysQuery();
    const value = useMemo(() => ({ keys, isLoaded }), [keys, isLoaded]);

    return <FavouriteKeysContext.Provider value={value}>{children}</FavouriteKeysContext.Provider>;
}
