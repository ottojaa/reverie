import { createContext, useContext } from 'react';

/** What a page drawn as a dive's preview is told: where it is scrolled to, and where its content element goes. */
export interface PreviewContextValue {
    /** The scroll position the preview is drawn at: the new page's top, or the parent's recorded position. */
    scrollTop: number;
    /** Receives the element that holds the page's content under its header: what the dive animates. */
    setContent(element: HTMLElement | null): void;
}

const PreviewContext = createContext<PreviewContextValue | null>(null);

export const PreviewProvider = PreviewContext.Provider;

/** Set when the page is a preview (an inert copy under a push), null on a live page. Constant for a component's lifetime. */
export function usePreview(): PreviewContextValue | null {
    return useContext(PreviewContext);
}
