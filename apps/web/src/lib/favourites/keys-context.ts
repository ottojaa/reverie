import { createContext } from 'react';

export interface FavouriteKeys {
    /** Which items are starred, as `toFavouriteKey` strings. */
    keys: ReadonlySet<string>;
    /** Whether the list has loaded yet (a badge pops only for a star made after that). */
    isLoaded: boolean;
}

export const NO_FAVOURITE_KEYS: FavouriteKeys = { keys: new Set<string>(), isLoaded: false };

/** Filled by `FavouriteKeysProvider`; outside it nothing is starred. */
export const FavouriteKeysContext = createContext<FavouriteKeys>(NO_FAVOURITE_KEYS);
