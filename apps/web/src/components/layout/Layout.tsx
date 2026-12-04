import { GlobalDropzone, UploadModal } from '@/components/upload';
import { ScrollContainerProvider } from '@/lib/ScrollContainerContext';
import { SectionEditProvider } from '@/lib/SectionEditContext';
import { dndMeasuring, useDefaultSensors } from '@/lib/dnd';
import { SelectionProvider } from '@/lib/selection';
import type { Announcements, DragCancelEvent, DragEndEvent, DragOverEvent, DragStartEvent } from '@dnd-kit/core';
import { DndContext, pointerWithin } from '@dnd-kit/core';
import { ReactNode, useRef, useState } from 'react';
import { DivePanel } from './DivePanel';
import { DivePreview } from './DivePreview';
import { Header } from './Header';
import { Sidebar } from './Sidebar';

/** What the sidebar's folder tree does with the drags of the layout's drag context. */
export interface TreeDragHandlers {
    handleDragStart: (event: DragStartEvent) => void;
    handleDragOver: (event: DragOverEvent) => void;
    handleDragEnd: (event: DragEndEvent) => void;
    handleDragCancel: (event: DragCancelEvent) => void;
}

interface LayoutProps {
    children: ReactNode;
}

export function Layout({ children }: LayoutProps) {
    const [isSidebarOpen, setIsSidebarOpen] = useState(false);
    const treeDragHandlersRef = useRef<TreeDragHandlers | null>(null);
    const mainRef = useRef<HTMLElement | null>(null);
    const defaultSensors = useDefaultSensors();

    const defaultAnnouncements: Announcements = {
        onDragStart: () => 'Picked up.',
        onDragMove: () => undefined,
        onDragOver: () => undefined,
        onDragEnd: () => 'Dropped.',
        onDragCancel: () => 'Moving cancelled.',
    };

    return (
        <SectionEditProvider>
            <SelectionProvider>
                <DndContext
                    sensors={defaultSensors}
                    collisionDetection={pointerWithin}
                    measuring={dndMeasuring}
                    accessibility={{ announcements: defaultAnnouncements }}
                    onDragStart={(e) => treeDragHandlersRef.current?.handleDragStart(e)}
                    onDragOver={(e) => treeDragHandlersRef.current?.handleDragOver(e)}
                    onDragEnd={(e) => treeDragHandlersRef.current?.handleDragEnd(e)}
                    onDragCancel={(e) => treeDragHandlersRef.current?.handleDragCancel(e)}
                >
                    <div className="flex h-dvh overflow-hidden bg-background">
                        <Sidebar isOpen={isSidebarOpen} onClose={() => setIsSidebarOpen(false)} treeDragHandlersRef={treeDragHandlersRef} />
                        <div className="flex flex-1 flex-col overflow-hidden">
                            <Header onMenuClick={() => setIsSidebarOpen((v) => !v)} />
                            <GlobalDropzone>
                                <ScrollContainerProvider value={mainRef}>
                                    <main ref={mainRef} id="main-scroll-area" data-scroll-restoration-id="main-scroll-area" className="flex-1 overflow-auto">
                                        {children}
                                    </main>
                                </ScrollContainerProvider>
                                <DivePreview />
                                <DivePanel />
                            </GlobalDropzone>
                        </div>
                        <UploadModal />
                    </div>
                </DndContext>
            </SelectionProvider>
        </SectionEditProvider>
    );
}
