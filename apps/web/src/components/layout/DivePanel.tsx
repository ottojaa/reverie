import { useDiveRig } from '@/lib/browse/dive/rig/useDiveRig';
import { useIsMobile } from '@/lib/hooks/useIsMobile';
import { useLocation } from '@tanstack/react-router';
import { SlidersHorizontal, X } from 'lucide-react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject, type SyntheticEvent } from 'react';
import { ControlRow, PresetButtons, SettingsFoot } from './DivePanelControls';

const OPEN_MS = 0.16;

/** Pages with a folder dive: the browse pages (a folder, a library-wide list, the dashboard), not search, favourites, documents or settings. */
function isDivePage(pathname: string): boolean {
    return pathname === '/browse' || pathname.startsWith('/browse/');
}

/** The panel is no part of the page under it: a click in it must not reach the page's own handlers (selection, box select). */
function keepToPanel(event: SyntheticEvent) {
    event.stopPropagation();
}

/**
 * The page listens on `document` for a press (it hides the keyboard ring) and for a click (a click on empty space clears the
 * selection). A press that starts on the panel is stopped before it gets there, and so is the click that ends a drag out over
 * the page, which the browser aims at an element of the page rather than at the panel.
 */
function useKeepPageOut(trigger: RefObject<HTMLElement | null>, panel: RefObject<HTMLElement | null>) {
    useEffect(() => {
        let isPressInPanel = false;
        const isInPanel = (target: EventTarget | null) => target instanceof Node && [trigger, panel].some((part) => part.current?.contains(target));

        const onPress = (event: PointerEvent) => {
            isPressInPanel = isInPanel(event.target);

            if (isPressInPanel) event.stopPropagation();
        };

        const onClick = (event: MouseEvent) => {
            if (isPressInPanel && !isInPanel(event.target)) event.stopPropagation();

            isPressInPanel = false;
        };

        window.addEventListener('pointerdown', onPress, true);
        window.addEventListener('click', onClick, true);

        return () => {
            window.removeEventListener('pointerdown', onPress, true);
            window.removeEventListener('click', onClick, true);
        };
    }, [trigger, panel]);
}

/**
 * The test rig for the folder dive: a round button above the upload button that opens a floating panel of the dive's
 * settings. It sits beside the page, never inside it, so no dive moves it and no frozen copy holds it. Whether it is open
 * lasts as long as the app runs (the layout stays mounted across navigation), not across a relaunch.
 */
export function DivePanel() {
    const { pathname } = useLocation();
    const isMobile = useIsMobile();
    // Held here, not in the view: the view is gone on a document, search or favourites page, and the panel is still open on the way back.
    const [isOpen, setIsOpen] = useState(false);

    if (isMobile || !isDivePage(pathname)) return null;

    return <DivePanelView isOpen={isOpen} setIsOpen={setIsOpen} />;
}

function DivePanelView({ isOpen, setIsOpen }: { isOpen: boolean; setIsOpen: (isOpen: boolean) => void }) {
    const reduceMotion = useReducedMotion();
    const rig = useDiveRig();
    const trigger = useRef<HTMLButtonElement>(null);
    const panel = useRef<HTMLElement>(null);
    const closeButton = useRef<HTMLButtonElement>(null);
    const isReturningFocus = useRef(false);
    // What the panel was when this view mounted: a panel that was already open on the way back from a document page must not take focus from the page arriving.
    const wasOpen = useRef(isOpen);

    useKeepPageOut(trigger, panel);

    useEffect(() => {
        const isOpening = isOpen && !wasOpen.current;

        wasOpen.current = isOpen;

        if (isOpening) return closeButton.current?.focus();

        if (isOpen) return;

        if (!isReturningFocus.current) return;

        isReturningFocus.current = false;
        trigger.current?.focus();
    }, [isOpen]);

    const close = () => {
        isReturningFocus.current = panel.current?.contains(document.activeElement) ?? false;
        setIsOpen(false);
    };

    // Escape is left to travel on: a push in progress is cancelled by it.
    const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape') close();
    };

    return (
        <>
            {!isOpen && (
                <button
                    ref={trigger}
                    type="button"
                    aria-label="Folder dive settings"
                    onClick={(event) => {
                        keepToPanel(event);
                        setIsOpen(true);
                    }}
                    onPointerDown={keepToPanel}
                    onMouseDown={keepToPanel}
                    className="fixed right-6 bottom-[100px] z-30 flex size-10 items-center justify-center rounded-full border border-border bg-card text-muted-foreground shadow-[0_6px_20px_rgba(0,0,0,0.5)] transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
                >
                    <SlidersHorizontal className="size-[18px]" />
                </button>
            )}
            <AnimatePresence>
                {isOpen && (
                    <motion.aside
                        ref={panel}
                        aria-label="Folder dive settings"
                        initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: reduceMotion ? 1 : 0.96 }}
                        transition={{ duration: reduceMotion ? 0 : OPEN_MS, ease: 'easeOut' }}
                        onKeyDown={onKeyDown}
                        onClick={keepToPanel}
                        onPointerDown={keepToPanel}
                        onMouseDown={keepToPanel}
                        className="fixed top-[72px] right-4 bottom-[100px] z-[35] flex w-[332px] origin-bottom-right flex-col overflow-hidden rounded-xl border border-border bg-card shadow-[0_18px_48px_rgba(0,0,0,0.6)]"
                    >
                        <header className="flex items-center gap-2 border-b border-border py-3 pr-3 pl-4">
                            <h2 className="text-sm font-semibold">Folder dive</h2>
                            <span className="rounded-full bg-secondary px-2 py-0.5 font-mono text-[11px] text-muted-foreground">test rig</span>
                            <button
                                ref={closeButton}
                                type="button"
                                aria-label="Close folder dive settings"
                                onClick={close}
                                className="ml-auto flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none"
                            >
                                <X className="size-4" />
                            </button>
                        </header>
                        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto overscroll-contain px-4 pt-3 pb-3.5">
                            <PresetButtons rig={rig} />
                            {rig.controls.map((control) => (
                                <ControlRow key={control.key} control={control} rig={rig} />
                            ))}
                        </div>
                        <SettingsFoot rig={rig} />
                    </motion.aside>
                )}
            </AnimatePresence>
        </>
    );
}
