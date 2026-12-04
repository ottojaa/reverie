import { useEffect, useRef, type RefObject } from 'react';

export interface Push {
    /** 'in' is a pinch out or Cmd + scroll up: towards the content. */
    direction: 'in' | 'out';
    /** Where the pointer was, in viewport px. */
    x: number;
    y: number;
}

export interface PushHandlers {
    /** 0 to 1 as the fingers move, back towards 0 when they reverse; `push.direction` says which way (it flips after crossing 0). */
    onProgress?(progress: number, push: Push): void;
    /** The push went through. Once per gesture, unless `repeat` is set. */
    onCommit(push: Push): void;
    /** The fingers let go (or Escape was pressed) before 1. */
    onCancel?(push: Push): void;
    /** Keep committing from one continued push, after a short lock each time; once per gesture when false or left out. */
    repeat?: boolean;
}

/** Quiet time after the last wheel event that ends a gesture: a pinch has no end event, so a rest is the end. */
export const PUSH_IDLE_MS = 220;

/** With `repeat`, how long after a commit a push that keeps going may commit again. */
export const PUSH_REPEAT_LOCK_MS = 400;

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
    /** The input rested: a push that has not committed is cancelled. */
    rest(): void;
    /** Cancels a push that has not committed and ignores the rest of this gesture's events (Escape). */
    cancel(): void;
    /** A push is under way: some progress, not yet committed or cancelled. */
    isActive(): boolean;
}

/** What several trackers share, so one gesture is one gesture even where its target went away (a commit swaps the page). */
export interface PushLock {
    lastAt: number;
    isLocked: boolean;
    /** The tracker whose commit set the lock: only it may lift the lock early (`repeat`), not a successor on a new page. */
    owner: object | null;
}

export function createPushLock(): PushLock {
    return { lastAt: Number.NEGATIVE_INFINITY, isLocked: false, owner: null };
}

export interface PushOptions {
    repeat?: boolean;
    onProgress?: (progress: number, push: Push) => void;
    onCancel?: (push: Push) => void;
    /** Shared with other trackers; each has its own when left out. */
    lock?: PushLock;
}

/**
 * The gesture's arithmetic, without a DOM or a clock of its own: wheel events with Ctrl (a pinch) or Cmd held add up,
 * and a push commits once at 1. Then it is locked until the input has rested for PUSH_IDLE_MS, so a flick's momentum tail
 * or a pinch that goes on is still the one gesture. With `repeat`, the lock also ends PUSH_REPEAT_LOCK_MS after the
 * commit, so a push that keeps going commits again. Below 1 it reports progress both ways, and a push that rests (`rest`,
 * or the next event after a rest) before 1 is cancelled.
 */
export function createPush(onCommit: (push: Push) => void, options: PushOptions = {}): PushTracker {
    const lock = options.lock ?? createPushLock();
    const self = {};
    let amount = 0;
    let committedAt = Number.NEGATIVE_INFINITY;
    let last: Push = { direction: 'in', x: 0, y: 0 };

    function cancelPush() {
        if (amount === 0) return;

        amount = 0;
        options.onCancel?.(last);
    }

    return {
        wheel(event, now) {
            if (!event.ctrlKey && !event.metaKey) return false;

            if (now - lock.lastAt >= PUSH_IDLE_MS) {
                cancelPush();
                lock.isLocked = false;
            }

            lock.lastAt = now;

            if (lock.isLocked && options.repeat && lock.owner === self && now - committedAt >= PUSH_REPEAT_LOCK_MS) {
                amount = 0;
                lock.isLocked = false;
            }

            if (lock.isLocked) return true;

            const deltaPx = event.deltaMode === 0 ? event.deltaY : event.deltaY * LINE_PX;
            const perPx = event.metaKey && !event.ctrlKey ? SCROLL_PER_PX : PINCH_PER_PX;

            amount += Math.max(-MAX_PER_EVENT, Math.min(MAX_PER_EVENT, -deltaPx * perPx));
            last = { direction: amount === 0 ? last.direction : amount > 0 ? 'in' : 'out', x: event.clientX, y: event.clientY };

            if (Math.abs(amount) < 1) {
                options.onProgress?.(Math.abs(amount), last);

                return true;
            }

            amount = 0;
            lock.isLocked = true;
            lock.owner = self;
            committedAt = now;
            onCommit(last);

            return true;
        },
        rest: cancelPush,
        cancel() {
            cancelPush();
            lock.isLocked = true;
            lock.owner = null;
        },
        isActive: () => amount !== 0,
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

        attached.current = { element, detach: attach(element, latest) };
    });

    useEffect(
        () => () => {
            attached.current?.detach();
            attached.current = null;
        },
        [],
    );
}

/** One gesture's worth of state for every target of the page: a commit ends a target's page, its successor must not start over. */
const sharedLock = createPushLock();

/** Wires a tracker to the element's wheel events, a rest timer and Escape; returns the way back. */
function attach(element: HTMLElement, latest: RefObject<PushHandlers | null>): () => void {
    const tracker = createPush((push) => latest.current?.onCommit(push), {
        get repeat() {
            return latest.current?.repeat;
        },
        onProgress: (progress, push) => latest.current?.onProgress?.(progress, push),
        onCancel: (push) => latest.current?.onCancel?.(push),
        lock: sharedLock,
    });
    let timer: number | undefined;

    const onWheel = (event: WheelEvent) => {
        if (!tracker.wheel(event, event.timeStamp)) return;

        event.preventDefault();
        window.clearTimeout(timer);
        timer = window.setTimeout(tracker.rest, PUSH_IDLE_MS);
    };

    const onKeyDown = (event: KeyboardEvent) => {
        if (event.key === 'Escape' && tracker.isActive()) tracker.cancel();
    };

    element.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);

    return () => {
        window.clearTimeout(timer);
        tracker.rest();
        element.removeEventListener('wheel', onWheel);
        window.removeEventListener('keydown', onKeyDown);
    };
}
