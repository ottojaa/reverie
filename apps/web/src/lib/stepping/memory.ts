/**
 * What the document page last showed, left for the list it was opened from. The list is gone while the document page is open
 * and is built again on the way back, so the one thing that can carry this across is the module, not a component.
 */
interface ShownMemory {
    /** The router key of the list's history entry. */
    entry: string;
    /** `sourceKey` of the list: a page can hold two lists (the library has Recently added and Latest photos), only the one opened from takes it. */
    list: string;
    /** The last document shown, or null when it has left the list and nothing took its place. */
    id: string | null;
    /** One step or more was taken: the list scrolls to the item and shows the ring. */
    moved: boolean;
    /** The way back was Esc: the ring is shown (the list stays where it was). */
    viaEsc: boolean;
}

let memory: ShownMemory | null = null;

/** The document page shows `id`; steps already taken in the same visit stay counted. */
export function noteShown(entry: string, list: string, id: string | null): void {
    const same = memory?.entry === entry && memory.list === list;

    memory = { entry, list, id, moved: same ? memory!.moved : false, viaEsc: false };
}

/** A step was taken. */
export function noteStepped(): void {
    if (memory) memory = { ...memory, moved: true };
}

/** The way back is Esc. */
export function noteEscape(): void {
    if (memory) memory = { ...memory, viaEsc: true };
}

/** The list at history entry `entry` with the key `list` takes what was left for it; once, then it is gone. Another list gets nothing. */
export function takeShown(entry: string, list: string): ShownMemory | null {
    if (memory?.entry !== entry || memory.list !== list) return null;

    const taken = memory;
    memory = null;

    return taken;
}
