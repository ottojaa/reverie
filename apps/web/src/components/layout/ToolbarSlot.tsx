import { createContext, useContext, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/** The element in the toolbar where pages put their own controls (view switch, sort); null until the toolbar has mounted. */
export const ToolbarSlotContext = createContext<HTMLElement | null>(null);

/** Where `InToolbar` content lands. Rendered once, by the toolbar. */
export function ToolbarSlot({ setElement }: { setElement: (element: HTMLElement | null) => void }) {
    return <div ref={setElement} className="flex shrink-0 items-center gap-1" />;
}

/**
 * Renders its children in the toolbar instead of the page. They stay part of the page's React tree, so the page's
 * handlers and state keep working; only the DOM position moves.
 */
export function InToolbar({ children }: { children: ReactNode }) {
    const slot = useContext(ToolbarSlotContext);

    if (!slot) return null;

    return createPortal(children, slot);
}
