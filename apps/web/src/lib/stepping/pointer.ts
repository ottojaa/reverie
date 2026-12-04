/** True on a touch screen: stepping is a desktop feature, so the touch layouts get no state, arrows or counter. Read when needed, not subscribed to. */
export function isCoarsePointer(): boolean {
    return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
}
