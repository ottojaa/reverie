const FOCUSABLE = 'button, a[href], [tabindex]';

/**
 * Puts the keyboard focus on the item of a list that shows document `id` (an element carrying `data-document-id`), for lists
 * the ring of the keyboard grid does not cover. Scrolls to it when `moved`, else leaves the page where it is. False while the
 * item is not on the page (yet), which `StepList` tries again a frame later.
 */
export function focusItem(root: HTMLElement | null, id: string, moved: boolean): boolean {
    const item = root?.querySelector<HTMLElement>(`[data-document-id="${CSS.escape(id)}"]`);
    // A row marks its wrapper; the thing to focus is the button inside it.
    const target = item?.matches(FOCUSABLE) ? item : item?.querySelector<HTMLElement>(FOCUSABLE);

    if (!item || !target) return false;

    if (moved) item.scrollIntoView({ block: 'nearest' });

    target.focus({ preventScroll: true });

    return true;
}
