import { useCallback, useState } from 'react';
import { usePanelRef, type PanelSize } from 'react-resizable-panels';
import type { ShellMode } from './useShellMode';

export interface DetailsPaneControl {
    isOpen: boolean;
    toggle: () => void;
    close: () => void;
    /** Attach to the details `Panel` (wide mode only). */
    panelRef: ReturnType<typeof usePanelRef>;
    /** Attach to the details `Panel`'s `onResize` (wide mode only). */
    onPanelResize: (size: PanelSize) => void;
}

/**
 * Whether the details pane is showing. In a wide window it is a collapsible panel, so the panel's own size is the
 * truth (and the stored layout remembers it); in smaller windows it is an overlay that starts closed.
 */
export function useDetailsPane(mode: ShellMode): DetailsPaneControl {
    const panelRef = usePanelRef();
    const [isPanelOpen, setIsPanelOpen] = useState(true);
    const [isOverlayOpen, setIsOverlayOpen] = useState(false);
    const isPanel = mode === 'wide';

    const toggle = useCallback(() => {
        if (!isPanel) return setIsOverlayOpen((open) => !open);

        const panel = panelRef.current;

        if (panel?.isCollapsed()) panel.expand();
        else panel?.collapse();
    }, [isPanel, panelRef]);

    const close = useCallback(() => {
        if (isPanel) return panelRef.current?.collapse();

        setIsOverlayOpen(false);
    }, [isPanel, panelRef]);

    const onPanelResize = useCallback((size: PanelSize) => setIsPanelOpen(size.asPercentage > 0), []);

    return { isOpen: isPanel ? isPanelOpen : isOverlayOpen, toggle, close, panelRef, onPanelResize };
}
