import { cn } from '@/lib/utils';
import type { ReactNode } from 'react';
import { Group, Panel, Separator, useDefaultLayout } from 'react-resizable-panels';
import type { DetailsPaneControl } from './useDetailsPane';
import type { ShellMode } from './useShellMode';

const PANEL_IDS: Record<'wide' | 'mid', string[]> = {
    wide: ['sidebar', 'content', 'details'],
    mid: ['sidebar', 'content'],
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
    /** Only `wide` and `mid` have panels; a narrow window has nothing to resize. */
    mode: Exclude<ShellMode, 'narrow'>;
    sidebar: ReactNode;
    content: ReactNode;
    details: ReactNode;
    detailsPane: DetailsPaneControl;
}

/**
 * Sidebar | content | details as resizable panels. Each mode keeps its own stored sizes, because a layout saved for one
 * set of panels cannot be restored into another. The details panel stays mounted when collapsed, so toggling it never
 * remounts the page.
 */
export function PanelFrame({ mode, sidebar, content, details, detailsPane }: PanelFrameProps) {
    const id = `reverie-shell-${mode}`;
    const layout = useDefaultLayout({ id, panelIds: PANEL_IDS[mode], storage: localStorage });

    return (
        <Group id={id} orientation="horizontal" defaultLayout={layout.defaultLayout} onLayoutChanged={layout.onLayoutChanged} className="min-h-0 flex-1">
            <Panel id="sidebar" defaultSize="240px" minSize="200px" maxSize="360px" groupResizeBehavior="preserve-pixel-size">
                {sidebar}
            </Panel>
            <ResizeHandle label="Resize sidebar" />
            <Panel id="content" minSize="360px">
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
