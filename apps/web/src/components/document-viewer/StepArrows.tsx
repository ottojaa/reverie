import type { Stepping } from '@/lib/stepping/useStepping';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

interface StepArrowsProps {
    stepping: Stepping;
    /** The document on show: its picture or video is what the arrows sit inside of. */
    documentId: string;
}

/** How far in from the edge of the picture (or of the pane, where the viewer has no single picture) an arrow sits. */
const EDGE_INSET_PX = 16;

interface Insets {
    left: number;
    right: number;
    /** Where the arrows' middle sits, down from the top of the pane; null puts it at the pane's middle. */
    centerY: number | null;
}

const PANE_INSETS: Insets = { left: EDGE_INSET_PX, right: EDGE_INSET_PX, centerY: null };

/** Where the arrows go: inside the edges of the picture or video of `documentId`, else inside the pane's own edges. */
function measureInsets(pane: HTMLElement, layer: HTMLElement, documentId: string): Insets {
    const media = pane.querySelector(`[data-step-doc="${CSS.escape(documentId)}"] :is(img, video)`);

    if (!media) return PANE_INSETS;

    const box = media.getBoundingClientRect();
    const paneBox = pane.getBoundingClientRect();

    if (box.width === 0) return PANE_INSETS;

    return {
        left: Math.max(box.left - paneBox.left, 0) + EDGE_INSET_PX,
        right: Math.max(paneBox.right - box.right, 0) + EDGE_INSET_PX,
        centerY: box.top - layer.getBoundingClientRect().top + box.height / 2,
    };
}

/** Follows the size of the picture the arrows sit in, and of the pane around it. */
function useArrowInsets(documentId: string) {
    const paneRef = useRef<HTMLDivElement>(null);
    const [insets, setInsets] = useState<Insets>(PANE_INSETS);

    useEffect(() => {
        const layer = paneRef.current;
        const pane = layer?.parentElement;

        if (!layer || !pane) return;

        const selector = `[data-step-doc="${CSS.escape(documentId)}"] :is(img, video)`;
        const observer = new ResizeObserver(() => update());
        let watched: Element | null = null;

        function update() {
            const next = measureInsets(pane!, layer!, documentId);

            setInsets((current) => (current.left === next.left && current.right === next.right && current.centerY === next.centerY ? current : next));

            // The viewer loads after the page does: pick its picture up as soon as it is there.
            const media = pane!.querySelector(selector);

            if (!media || media === watched) return;

            watched = media;
            observer.observe(media);
        }

        observer.observe(pane);
        update();

        // The next document slides in from the side, and its viewer may still be loading: measure again as it settles.
        const timers = [100, 250, 500, 1000].map((ms) => window.setTimeout(update, ms));

        return () => {
            observer.disconnect();
            timers.forEach(window.clearTimeout);
        };
    }, [documentId]);

    return { paneRef, insets };
}

const ARROW =
    'pointer-events-auto absolute top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-full bg-[rgba(10,10,10,0.6)] text-white shadow-[0_2px_10px_rgba(0,0,0,0.35)] backdrop-blur-[6px] outline-none transition-[opacity,background-color] duration-150 motion-reduce:transition-none opacity-0 group-hover/step:opacity-100 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring hover:bg-[rgba(10,10,10,0.8)]';

/**
 * Previous and next, over the left and right edges of the document. They fade in while the pointer is over the document (or
 * one has the keyboard) and are not drawn at an end of the list. The parent is the `group/step` the pointer is over.
 */
export function StepArrows({ stepping, documentId }: StepArrowsProps) {
    const { paneRef, insets } = useArrowInsets(documentId);

    return (
        <div ref={paneRef} className="pointer-events-none absolute inset-x-0 top-14 bottom-0 z-20">
            {stepping.hasPrevious && (
                <button
                    type="button"
                    aria-label="Previous"
                    title="Previous (←)"
                    onClick={() => stepping.step(-1)}
                    style={{ left: insets.left, ...(insets.centerY !== null && { top: insets.centerY }) }}
                    className={ARROW}
                >
                    <ChevronLeft className="size-5" strokeWidth={2} />
                </button>
            )}
            {stepping.hasNext && (
                <button
                    type="button"
                    aria-label="Next"
                    title="Next (→)"
                    onClick={() => stepping.step(1)}
                    style={{ right: insets.right, ...(insets.centerY !== null && { top: insets.centerY }) }}
                    className={ARROW}
                >
                    <ChevronRight className="size-5" strokeWidth={2} />
                </button>
            )}
        </div>
    );
}
