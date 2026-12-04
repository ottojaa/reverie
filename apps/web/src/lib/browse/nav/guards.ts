const TYPING = 'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="searchbox"], [role="combobox"]';
const OVERLAYS = '[role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"]';
/** Widgets that own the arrow keys when focused. */
const OWNS_ARROWS = '[role="radiogroup"], [role="tablist"], [role="toolbar"], [role="slider"], [role="tree"], [role="grid"]';

/** A player or scroller that moves with the arrow keys while it is focused (marked `data-owns-arrows` where it is not a native widget). */
const PLAYS_WITH_ARROWS = 'video, audio, [data-owns-arrows]';

/** True when ←/→ aimed at `target` belong to what is focused there: a slider, tab list, video or PDF scroller. */
export function ownsArrowKeys(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest(`${OWNS_ARROWS}, ${PLAYS_WITH_ARROWS}`) !== null;
}

/** True when the key was typed into something that takes text. */
export function isTypingTarget(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest(TYPING) !== null;
}

/** True while a dialog, menu or list popup is on screen (closed Radix content is unmounted, but one fading out is marked closed). */
export function hasOverlayOpen(root: Document): boolean {
    for (const el of Array.from(root.querySelectorAll(OVERLAYS))) {
        if (el.closest('[data-state="closed"]')) continue;

        if (el instanceof HTMLElement && el.hidden) continue;

        return true;
    }

    return false;
}

/**
 * Whether a key aimed at `target` is the page's to handle: not typed text, not inside a widget that owns the arrows, and
 * from the page content (or nowhere in particular), not from the sidebar or the top bar.
 */
export function isPageKeyTarget(target: EventTarget | null, scrollArea: Element | null): boolean {
    if (!(target instanceof Element)) return false;

    if (isTypingTarget(target)) return false;

    if (target.closest(OWNS_ARROWS)) return false;

    if (target === document.body || target === document.documentElement) return true;

    return scrollArea?.contains(target) ?? false;
}

/** Things that act on Enter and Space themselves; a key aimed at one of them is theirs, even while the ring is showing. */
const ACTIVATES =
    'button, a[href], summary, [role="button"], [role="link"], [role="menuitem"], [role="checkbox"], [role="switch"], [role="tab"], [role="option"]';

/** True when `target` is a button, link or similar: Enter and Space on it do what it does, not what the page's ring would. */
export function isActivatableTarget(target: EventTarget | null): boolean {
    return target instanceof Element && target.closest(ACTIVATES) !== null;
}
