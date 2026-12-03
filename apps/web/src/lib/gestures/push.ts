import { useEffect, useRef, type RefObject } from 'react';

export interface Push {
    /** 'in' is a pinch out or Cmd + scroll up: towards the content. */
    direction: 'in' | 'out';
    /** Where the pointer was, in viewport px. */
    x: number;
    y: number;
}

export interface PushHandlers {
    /** The push went through. Once per gesture. */
    onCommit(push: Push): void;
}

/** Quiet time after the last wheel event that ends a gesture: a pinch has no end event, so a rest is the end. */
export const PUSH_IDLE_MS = 220;

/** How much of a step one wheel delta px is worth; a pinch sends small deltas, Cmd + scroll larger ones. */
const PINCH_PER_PX = 0.025;
const SCROLL_PER_PX = 0.008;
/** The most one event can add, so a single hard flick cannot skip past the commit's lock. */
const MAX_PER_EVENT = 0.5;
const LINE_PX = 16;

/** The parts of a wheel event the gesture reads. */
export interface PushWheel {
    deltaY: number;
    deltaMode: number;
    ctrlKey: boolean;
    metaKey: boolean;
    clientX: number;
    clientY: number;
}

export interface PushTracker {
    /** Feeds one wheel event at time `now` (ms). True when it is part of a push: the caller then cancels its default. */
    wheel(event: PushWheel, now: number): boolean;
}

/**
 * The gesture's arithmetic, without a DOM or a clock of its own: wheel events with Ctrl (a pinch) or Cmd held add up,
 * and a push commits once at 1. Then it is locked until the input has rested for PUSH_IDLE_MS, so a flick's momentum tail
 * or a pinch that goes on is still the one gesture.
 */
export function createPush(onCommit: (push: Push) => void): PushTracker {
    let amount = 0;
    let lastAt = Number.NEGATIVE_INFINITY;
    let isLocked = false;

    return {
        wheel(event, now) {
            if (!event.ctrlKey && !event.metaKey) return false;

            if (now - lastAt >= PUSH_IDLE_MS) {
                amount = 0;
                isLocked = false;
            }

            lastAt = now;

            if (isLocked) return true;

            const deltaPx = event.deltaMode === 0 ? event.deltaY : event.deltaY * LINE_PX;
            const perPx = event.metaKey && !event.ctrlKey ? SCROLL_PER_PX : PINCH_PER_PX;
            amount += Math.max(-MAX_PER_EVENT, Math.min(MAX_PER_EVENT, -deltaPx * perPx));

            if (Math.abs(amount) < 1) return true;

            const direction = amount > 0 ? 'in' : 'out';
            amount = 0;
            isLocked = true;
            onCommit({ direction, x: event.clientX, y: event.clientY });

            return true;
        },
    };
}

/**
 * Makes `ref`'s element a target for Cmd + scroll and pinch pushes over it, while `handlers` is set. Other wheel events
 * are left alone. The element is looked at after every render, so a target that mounts later (or is swapped) is picked up.
 */
export function usePushTarget(ref: RefObject<HTMLElement | null>, handlers: PushHandlers | null): void {
    const latest = useRef(handlers);
    const attached = useRef<{ element: HTMLElement; detach: () => void } | null>(null);
    const isEnabled = handlers !== null;

    latest.current = handlers;

    // No dependency list on purpose: the ref's element can appear in any render.
    useEffect(() => {
        const element = isEnabled ? ref.current : null;

        if (element === (attached.current?.element ?? null)) return;

        attached.current?.detach();
        attached.current = null;

        if (!element) return;

        const tracker = createPush((push) => latest.current?.onCommit(push));

        const onWheel = (event: WheelEvent) => {
            if (tracker.wheel(event, event.timeStamp)) event.preventDefault();
        };

        element.addEventListener('wheel', onWheel, { passive: false });
        attached.current = { element, detach: () => element.removeEventListener('wheel', onWheel) };
    });

    useEffect(
        () => () => {
            attached.current?.detach();
            attached.current = null;
        },
        [],
    );
}
