import type { PlaceLookup } from './lookup-place';

/**
 * The place columns of photo_metadata to write for a place. An answer from a dataset (`place_version` set) replaces all
 * four, empty ones included, so an old district never stays under a new city. Without one only what is known is
 * written, so nothing stored is erased.
 */
export function toPlaceColumns(place: PlaceLookup): Partial<PlaceLookup> {
    if (place.place_version !== null) return place;

    return Object.fromEntries(Object.entries(place).filter(([, value]) => value !== null));
}
