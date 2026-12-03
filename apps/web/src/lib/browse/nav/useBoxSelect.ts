import { useScrollContainer } from '@/lib/ScrollContainerContext';
import { useSelectionOptional } from '@/lib/selection';
import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { hitItems } from './geometry.js';
import type { NavModel } from './useBrowseNav.js';
import { useLatest } from './useLatest.js';

/** A press this far from where it started is a drag, not a click. */
const DRAG_THRESHOLD = 4;
/** Within this many px of the scroll area's top or bottom the page scrolls under a dragging pointer. */
const EDGE_ZONE = 48;
const MAX_SCROLL_PER_FRAME = 28;

/** Where a press may start a box: not on anything that has a click, a drag or a caret of its own. */
const NOT_EMPTY =
    'a, button, input, textarea, select, label, summary, [role="button"], [role="menuitem"], [contenteditable], [data-document-card], [data-no-box]';

interface Drag {
    /** Where the press began, in the scroll area's content coordinates (so it stays put as the page scrolls) and on screen. */
    startX: number;
    startY: number;
    startClientX: number;
    startClientY: number;
    clientX: number;
    clientY: number;
    pointerId: number;
    active: boolean;
    base: Set<string>;
    additive: boolean;
    /** What the box touched at the last update; null until the first, which always writes the selection. */
    hits: string[] | null;
    frame: number | null;
}

/** A press on the scroll area's own scrollbar is for scrolling. */
function isOnScrollbar(scroller: HTMLElement, e: PointerEvent): boolean {
    const bounds = scroller.getBoundingClientRect();

    return e.clientX > bounds.left + scroller.clientLeft + scroller.clientWidth || e.clientY > bounds.top + scroller.clientTop + scroller.clientHeight;
}

const sameIds = (a: string[], b: string[]) => a.length === b.length && a.every((id, i) => id === b[i]);

/**
 * Dragging from empty space draws a box and selects the items it touches, from the lists' geometry so rows that are not
 * mounted count. ⌘ adds to the selection. The returned `consumeClick` tells the page's click-outside clear that the click
 * ending a drag is not a click on empty space.
 */
export function useBoxSelect({ model, frameRef, boxRef }: { model: NavModel; frameRef: RefObject<HTMLElement | null>; boxRef: RefObject<HTMLElement | null> }) {
    const scrollerRef = useScrollContainer();
    const selection = useSelectionOptional();
    const live = useLatest({ selection });
    const suppressClick = useRef(false);

    useEffect(() => {
        const frame = frameRef.current;
        const scroller = scrollerRef.current;
        const box = boxRef.current;

        if (!frame || !scroller || !box) return;

        let drag: Drag | null = null;

        const toContent = (clientX: number, clientY: number) => {
            const bounds = scroller.getBoundingClientRect();
            const x = Math.min(bounds.right, Math.max(bounds.left, clientX));
            const y = Math.min(bounds.bottom, Math.max(bounds.top, clientY));

            return { x: x - bounds.left - scroller.clientLeft + scroller.scrollLeft, y: y - bounds.top - scroller.clientTop + scroller.scrollTop };
        };

        const paint = (rect: { left: number; top: number; right: number; bottom: number }) => {
            const bounds = scroller.getBoundingClientRect();
            const origin = frame.getBoundingClientRect();
            const dx = origin.left - bounds.left - scroller.clientLeft + scroller.scrollLeft;
            const dy = origin.top - bounds.top - scroller.clientTop + scroller.scrollTop;
            box.style.transform = `translate(${rect.left - dx}px, ${rect.top - dy}px)`;
            box.style.width = `${rect.right - rect.left}px`;
            box.style.height = `${rect.bottom - rect.top}px`;
        };

        const update = () => {
            const current = drag;
            const selected = live.current.selection;

            if (!current?.active || !selected) return;

            const point = toContent(current.clientX, current.clientY);
            const rect = {
                left: Math.min(current.startX, point.x),
                top: Math.min(current.startY, point.y),
                right: Math.max(current.startX, point.x),
                bottom: Math.max(current.startY, point.y),
            };
            paint(rect);

            const hits = hitItems(model.registry.snapshot(scroller).layout, rect);

            if (current.hits && sameIds(hits, current.hits)) return;

            current.hits = hits;
            selected.selectAll(current.additive ? [...new Set([...current.base, ...hits])] : hits);
        };

        const tick = () => {
            const current = drag;

            if (!current) return;

            const bounds = scroller.getBoundingClientRect();
            const into =
                current.clientY < bounds.top + EDGE_ZONE
                    ? bounds.top + EDGE_ZONE - current.clientY
                    : current.clientY > bounds.bottom - EDGE_ZONE
                      ? bounds.bottom - EDGE_ZONE - current.clientY
                      : 0;
            const speed = Math.sign(into) * Math.min(MAX_SCROLL_PER_FRAME, (Math.abs(into) / EDGE_ZONE) * MAX_SCROLL_PER_FRAME);
            const before = scroller.scrollTop;
            scroller.scrollTop = before - speed;
            update();
            current.frame = requestAnimationFrame(tick);
        };

        const finish = (cancelled: boolean) => {
            const current = drag;
            drag = null;
            document.removeEventListener('pointermove', onMove);
            document.removeEventListener('pointerup', onUp);
            document.removeEventListener('pointercancel', onCancel);
            document.removeEventListener('keydown', onKey, true);

            if (!current) return;

            if (current.frame !== null) cancelAnimationFrame(current.frame);

            if (!current.active) return;

            document.body.style.userSelect = '';
            box.dataset.active = 'false';

            if (scroller.hasPointerCapture(current.pointerId)) scroller.releasePointerCapture(current.pointerId);

            // The click that ends the drag is on its way to the page's click-outside clear: let it pass, then forget it.
            window.setTimeout(() => (suppressClick.current = false), 0);

            const selected = live.current.selection;

            if (cancelled) return selected?.selectAll([...current.base]);

            // The first item the box touched is where a later Shift-click starts from, as in a file manager.
            const hits = current.hits ?? [];

            if (hits.length > 0) selected?.selectAll(current.additive ? [...new Set([...current.base, ...hits])] : hits, hits[0]);
            else if (!current.additive) selected?.clear();
        };

        const onMove = (e: PointerEvent) => {
            if (!drag) return;

            drag.clientX = e.clientX;
            drag.clientY = e.clientY;

            if (drag.active) return;

            if (Math.hypot(e.clientX - drag.startClientX, e.clientY - drag.startClientY) < DRAG_THRESHOLD) return;

            drag.active = true;
            suppressClick.current = true;
            document.body.style.userSelect = 'none';
            window.getSelection()?.removeAllRanges();
            scroller.setPointerCapture(drag.pointerId);
            box.dataset.active = 'true';
            drag.frame = requestAnimationFrame(tick);
        };

        const onUp = () => finish(false);
        const onCancel = () => finish(true);

        const onKey = (e: KeyboardEvent) => {
            if (e.key !== 'Escape') return;

            e.stopPropagation();
            finish(true);
        };

        const onDown = (e: PointerEvent) => {
            const selected = live.current.selection;

            if (!selected || e.pointerType !== 'mouse' || e.button !== 0) return;

            if (!(e.target instanceof Element) || e.target.closest(NOT_EMPTY)) return;

            if (isOnScrollbar(scroller, e)) return;

            const point = toContent(e.clientX, e.clientY);
            const additive = e.metaKey || e.ctrlKey;
            drag = {
                startX: point.x,
                startY: point.y,
                startClientX: e.clientX,
                startClientY: e.clientY,
                clientX: e.clientX,
                clientY: e.clientY,
                pointerId: e.pointerId,
                active: false,
                base: additive ? new Set(selected.selectedIds) : new Set(),
                additive,
                hits: null,
                frame: null,
            };
            document.addEventListener('pointermove', onMove);
            document.addEventListener('pointerup', onUp);
            document.addEventListener('pointercancel', onCancel);
            document.addEventListener('keydown', onKey, true);
        };

        // On the scroll area, not the frame: the page's padding around the lists is empty space too.
        scroller.addEventListener('pointerdown', onDown);

        return () => {
            scroller.removeEventListener('pointerdown', onDown);
            finish(true);
        };
    }, [model, frameRef, scrollerRef, boxRef, live]);

    const consumeClick = useCallback(() => suppressClick.current, []);

    return { consumeClick };
}
