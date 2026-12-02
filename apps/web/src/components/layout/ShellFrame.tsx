import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';
import { Group, Panel, Separator, useDefaultLayout } from 'react-resizable-panels';
import type { DetailsPaneControl } from './useDetailsPane';
import type { ShellMode } from './useShellMode';

const PANEL_IDS: Record<ShellMode, string[]> = {
    wide: ['sidebar', 'content', 'details'],
    mid: ['sidebar', 'content'],
    narrow: ['content'],
};

/** The thin line between two panels: a wider invisible hit area, a teal line while hovered, focused or dragged. */
function ResizeHandle({ label }: { label: string }) {
    return (
        <Separator
            aria-label={label}
            className={cn(
                'relative w-px shrink-0 bg-border outline-none transition-colors',
                'before:absolute before:inset-y-0 before:-left-1 before:-right-1 before:content-[""]',
                'data-[separator=hover]:bg-primary/40 data-[separator=focus]:bg-primary/60 data-[separator=active]:bg-primary',
            )}
        />
    );
}

interface PanelFrameProps {
    mode: ShellMode;
    /** Shown as a panel in a wide or mid window; a narrow window has it in a drawer instead. */
    sidebar: ReactNode;
    content: ReactNode;
    /** Shown as a panel in a wide window; a smaller one has it in an overlay instead. */
    details: ReactNode;
    detailsPane: DetailsPaneControl;
}

/**
 * Sidebar | content | details as resizable panels. The group and the content panel are the same in every mode and only
 * the panels around the content come and go, so resizing the window across a breakpoint never remounts the page. Each
 * set of panels keeps its own stored sizes, because a layout saved for one set cannot be restored into another. The
 * details panel stays mounted when collapsed, so toggling it never remounts the page either.
 */
export function PanelFrame({ mode, sidebar, content, details, detailsPane }: PanelFrameProps) {
    const layout = useDefaultLayout({ id: 'reverie-shell', panelIds: PANEL_IDS[mode], storage: localStorage });
    const hasSidebar = mode !== 'narrow';

    return (
        <Group
            id="reverie-shell"
            orientation="horizontal"
            defaultLayout={layout.defaultLayout}
            onLayoutChanged={layout.onLayoutChanged}
            className="min-h-0 flex-1"
        >
            {hasSidebar && (
                <>
                    <Panel id="sidebar" defaultSize="240px" minSize="200px" maxSize="360px" groupResizeBehavior="preserve-pixel-size">
                        {sidebar}
                    </Panel>
                    <ResizeHandle label="Resize sidebar" />
                </>
            )}
            <Panel id="content" minSize={hasSidebar ? '360px' : undefined}>
                {content}
            </Panel>
            {mode === 'wide' && (
                <>
                    <ResizeHandle label="Resize details" />
                    <Panel
                        id="details"
                        panelRef={detailsPane.panelRef}
                        onResize={detailsPane.onPanelResize}
                        defaultSize="320px"
                        minSize="260px"
                        maxSize="560px"
                        collapsible
                        collapsedSize="0px"
                        groupResizeBehavior="preserve-pixel-size"
                    >
                        {details}
                    </Panel>
                </>
            )}
        </Group>
    );
}
