import { DetailsPane } from '@/components/details/DetailsPane';
import { OrganizeModal } from '@/components/organize';
import { GlobalDropzone } from '@/components/upload';
import { ScrollContainerProvider } from '@/lib/ScrollContainerContext';
import { SectionEditProvider } from '@/lib/SectionEditContext';
import { dndMeasuring, useDefaultSensors } from '@/lib/dnd';
import { SelectionProvider } from '@/lib/selection';
import { useUpload } from '@/lib/upload';
import { pickFiles } from '@/lib/upload/pickFiles';
import type { Announcements } from '@dnd-kit/core';
import { DndContext, pointerWithin } from '@dnd-kit/core';
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { DetailsOverlay } from './DetailsOverlay';
import { OrganizeContext } from './OrganizeContext';
import { PanelFrame } from './ShellFrame';
import { Sidebar } from './Sidebar';
import { StatusBar } from './StatusBar';
import { SidebarDrawer } from './SidebarDrawer';
import { Toolbar } from './Toolbar';
import { ToolbarSlotContext } from './ToolbarSlot';
import type { TreeDragHandlers } from './treeDrag';
import { useClearSelectionOnNavigate } from './useClearSelectionOnNavigate';
import { useDetailsPane } from './useDetailsPane';
import { useShellMode } from './useShellMode';
import { useShellShortcuts } from './useShellShortcuts';

const dragAnnouncements: Announcements = {
    onDragStart: () => 'Picked up.',
    onDragMove: () => undefined,
    onDragOver: () => undefined,
    onDragEnd: () => 'Dropped.',
    onDragCancel: () => 'Moving cancelled.',
};

interface ShellBodyProps {
    treeDragHandlersRef: RefObject<TreeDragHandlers | null>;
    children: ReactNode;
}

function ShellBody({ treeDragHandlersRef, children }: ShellBodyProps) {
    const mode = useShellMode();
    const detailsPane = useDetailsPane(mode);
    const { addFiles } = useUpload();
    const [isDrawerOpen, setIsDrawerOpen] = useState(false);
    const [slotElement, setSlotElement] = useState<HTMLElement | null>(null);
    const mainRef = useRef<HTMLElement | null>(null);
    const closeDrawer = useCallback(() => setIsDrawerOpen(false), []);

    const upload = useCallback(async () => {
        const files = await pickFiles();

        if (files.length > 0) addFiles(files);
    }, [addFiles]);

    useShellShortcuts({ toggleDetails: detailsPane.toggle, upload });
    useClearSelectionOnNavigate();

    const isNarrow = mode === 'narrow';
    const sidebar = <Sidebar treeDragHandlersRef={treeDragHandlersRef} onClose={isNarrow ? closeDrawer : undefined} />;
    const details = (
        <div data-keep-selection className="h-full overflow-y-auto">
            <DetailsPane />
        </div>
    );
    const content = (
        <div className="flex h-full min-w-0 flex-col">
            <Toolbar
                onMenuClick={isNarrow ? () => setIsDrawerOpen((open) => !open) : undefined}
                onUpload={upload}
                isDetailsOpen={detailsPane.isOpen}
                onToggleDetails={detailsPane.toggle}
                setSlotElement={setSlotElement}
            />
            <ScrollContainerProvider value={mainRef}>
                <main ref={mainRef} id="main-scroll-area" data-scroll-restoration-id="main-scroll-area" className="flex-1 overflow-auto">
                    {children}
                </main>
            </ScrollContainerProvider>
        </div>
    );

    return (
        <ToolbarSlotContext.Provider value={slotElement}>
            <div className="flex h-dvh flex-col overflow-hidden bg-background">
                <GlobalDropzone>
                    {isNarrow ? (
                        <>
                            <SidebarDrawer isOpen={isDrawerOpen} onClose={closeDrawer}>
                                {sidebar}
                            </SidebarDrawer>
                            <div className="flex min-h-0 flex-1 flex-col">{content}</div>
                        </>
                    ) : (
                        <PanelFrame key={mode} mode={mode} sidebar={sidebar} content={content} details={details} detailsPane={detailsPane} />
                    )}
                    {mode !== 'wide' && (
                        <DetailsOverlay isOpen={detailsPane.isOpen} onClose={detailsPane.close}>
                            {details}
                        </DetailsOverlay>
                    )}
                </GlobalDropzone>
                <StatusBar />
            </div>
        </ToolbarSlotContext.Provider>
    );
}

/** The frame of every page but the canvas: sidebar | toolbar + content | details, with the providers they share. */
export function AppShell({ children }: { children: ReactNode }) {
    const [isOrganizeOpen, setIsOrganizeOpen] = useState(false);
    const treeDragHandlersRef = useRef<TreeDragHandlers | null>(null);
    const defaultSensors = useDefaultSensors();
    const openOrganize = useCallback(() => setIsOrganizeOpen(true), []);

    // Global keyboard shortcut: Cmd/Ctrl+Shift+O
    useEffect(() => {
        const handler = (e: KeyboardEvent) => {
            if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'o') {
                e.preventDefault();
                setIsOrganizeOpen((v) => !v);
            }
        };

        document.addEventListener('keydown', handler);

        return () => document.removeEventListener('keydown', handler);
    }, []);

    return (
        <OrganizeContext.Provider value={{ openOrganize }}>
            <SectionEditProvider>
                <SelectionProvider>
                    <DndContext
                        sensors={defaultSensors}
                        collisionDetection={pointerWithin}
                        measuring={dndMeasuring}
                        accessibility={{ announcements: dragAnnouncements }}
                        onDragStart={(e) => treeDragHandlersRef.current?.handleDragStart(e)}
                        onDragOver={(e) => treeDragHandlersRef.current?.handleDragOver(e)}
                        onDragEnd={(e) => treeDragHandlersRef.current?.handleDragEnd(e)}
                        onDragCancel={(e) => treeDragHandlersRef.current?.handleDragCancel(e)}
                    >
                        <ShellBody treeDragHandlersRef={treeDragHandlersRef}>{children}</ShellBody>
                        <OrganizeModal open={isOrganizeOpen} onOpenChange={setIsOrganizeOpen} />
                    </DndContext>
                </SelectionProvider>
            </SectionEditProvider>
        </OrganizeContext.Provider>
    );
}
