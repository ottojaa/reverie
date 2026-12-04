import { findScroller } from './freeze.js';

/** What a hidden live page must not act on while a push is held. */
const SWALLOWED_EVENTS = ['click', 'pointerdown', 'mousedown', 'dblclick', 'contextmenu'] as const;
const BARE_MODIFIERS = new Set(['Shift', 'Control', 'Alt', 'Meta']);

/** The hidden live page takes no clicks or keys of its own: they would act on a page that is not there to be seen. */
export function blockHiddenPage(from: HTMLElement): () => void {
    const swallow = (event: Event) => {
        if (!(event.target instanceof Node) || !from.contains(event.target)) return;

        event.stopPropagation();
        event.preventDefault();
    };

    const swallowKey = (event: KeyboardEvent) => {
        if (event.key === 'Escape' || BARE_MODIFIERS.has(event.key)) return;

        // The keys the page's own navigation acts on land on the body, the scroller or the page's frame (its parent's parent).
        const { target } = event;
        const isPageKey =
            target === document.body || target === findScroller() || target === from.parentElement?.parentElement || from.contains(target as Node);

        if (isPageKey) event.preventDefault();
    };

    for (const type of SWALLOWED_EVENTS) window.addEventListener(type, swallow, true);

    window.addEventListener('keydown', swallowKey, true);

    return () => {
        for (const type of SWALLOWED_EVENTS) window.removeEventListener(type, swallow, true);

        window.removeEventListener('keydown', swallowKey, true);
    };
}
