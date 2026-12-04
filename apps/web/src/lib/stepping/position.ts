/** Where the document on screen sits among the loaded ids. */
export interface ShownAt {
    /** Its index among the ids, or (once it has left the list) the index of the slot it held. */
    index: number;
    /** False once the list no longer holds it: `index` is then the slot it left. */
    present: boolean;
}

/**
 * Finds `id` among `ids`. When it is gone, the slot it was last seen in stands in for it (`lastIndex`, null if it was never
 * seen): the list moved up into the gap, so the slot now holds what came next. Null when the document was never in the list.
 */
export function locateShown(ids: string[], id: string, lastIndex: number | null): ShownAt | null {
    const index = ids.indexOf(id);

    if (index >= 0) return { index, present: true };

    if (lastIndex === null) return null;

    return { index: Math.min(lastIndex, ids.length), present: false };
}

/** The index of the item `by` places away (-1 or 1), counting a gone document's slot as already holding the next one. */
export function neighbourIndex(at: ShownAt, by: -1 | 1): number {
    if (at.present) return at.index + by;

    return by === 1 ? at.index : at.index - 1;
}

/** The place to show in the counter, counted from 1. */
export function positionOf(at: ShownAt, total: number): number {
    return Math.min(at.index + 1, Math.max(total, 1));
}
