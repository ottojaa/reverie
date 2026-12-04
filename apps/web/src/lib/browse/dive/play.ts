import { toEasing } from './easing.js';
import { findScroller, toRestingBox, toVisibleArea } from './freeze.js';
import { currentSettings, toDuration, type DiveSettings } from './settings.js';
import { STYLES } from './styles/index.js';
import { swap } from './styles/swap.js';
import type { DivePages, DiveScene, DiveStyle, Point, Rect } from './styles/style.js';

export type { DivePages, DiveWay } from './styles/style.js';

/** A push let go early runs back this much faster than it came. */
export const RUN_BACK_RATE = 1.5;

export interface StagedDive {
    /** Moves to a push's progress, 0 to 1 (how far a full push goes is inside). */
    seek(progress: number): void;
    /** Plays on from wherever it is; resolves at the end. */
    play(): Promise<void>;
    /** Runs back to the first frame, 1.5 times as fast; resolves when it is there. */
    runBack(): Promise<void>;
    /** Rebuilds the same dive on a new arriving element at the same time, playing or paused. */
    restage(arriving: HTMLElement): void;
    /** Cancels everything and puts back whatever the style styled or added; safe to call twice. */
    end(): void;
}

/** What one build of the style left behind: its animations, and how to look its origins up again or put it all back. */
interface Rig {
    animations: Animation[];
    lead: Animation;
    settle(): void;
    release(): void;
}

function toRect(box: Rect): Rect {
    return { left: box.left, top: box.top, width: box.width, height: box.height };
}

function toView(): Rect {
    const scroller = findScroller();

    return scroller ? toVisibleArea(scroller) : toRect(document.documentElement.getBoundingClientRect());
}

function isOnScreen(box: Rect, view: Rect): boolean {
    return box.left < view.left + view.width && box.left + box.width > view.left && box.top < view.top + view.height && box.top + box.height > view.top;
}

/** The folder's tile or row on the parent side, as it sits now; null when it is not on screen. */
function findTile(pages: DivePages, view: Rect): { box: Rect } | null {
    if (!pages.folderId) return null;

    const parent = pages.way === 'in' ? pages.leaving : pages.arriving;
    const element = Array.from(parent.querySelectorAll('[data-folder-id]')).find((candidate) => candidate.getAttribute('data-folder-id') === pages.folderId);

    if (!element) return null;

    const box = toRect(element.getBoundingClientRect());

    return isOnScreen(box, view) ? { box } : null;
}

function toStyle(settings: DiveSettings, tile: { box: Rect } | null): DiveStyle {
    const style = STYLES[settings.style] ?? swap;

    return style.anchored && !tile ? swap : style;
}

/** Builds the style's dive on the pages, paused, with the means to settle its origins and put everything back. */
function buildRig(pages: DivePages, settings: DiveSettings, tile: { box: Rect } | null): Rig {
    const view = toView();
    const saved = new Map<HTMLElement, Record<string, string>>();
    const added: HTMLElement[] = [];
    const pivots: Array<[HTMLElement, Point]> = [];

    const style: DiveScene['style'] = (element, props) => {
        const before = saved.get(element) ?? {};

        for (const [key, value] of Object.entries(props)) {
            before[key] ??= String(Reflect.get(element.style, key) ?? '');
            Reflect.set(element.style, key, value);
        }

        saved.set(element, before);
    };

    const place = ([element, point]: [HTMLElement, Point]) => {
        const rest = toRestingBox(element);

        style(element, { transformOrigin: `${point.x - rest.left}px ${point.y - rest.top}px` });
    };

    const scene: DiveScene = {
        ...pages,
        parent: pages.way === 'in' ? pages.leaving : pages.arriving,
        child: pages.way === 'in' ? pages.arriving : pages.leaving,
        tile,
        view,
        easing: toEasing(settings),
        style,
        pivot(element, point) {
            pivots.push([element, point]);
            place([element, point]);
        },
        add(element, into) {
            (into ?? document.body).append(element);
            added.push(element);
        },
    };
    const built = toStyle(settings, tile).build(scene, settings);

    for (const animation of built.animations) animation.pause();

    return {
        animations: built.animations,
        lead: built.lead ?? built.animations[0]!,
        settle: () => pivots.forEach(place),
        release() {
            for (const animation of built.animations) animation.cancel();

            for (const element of added) element.remove();

            for (const [element, before] of saved) {
                for (const [key, value] of Object.entries(before)) Reflect.set(element.style, key, value);
            }
        },
    };
}

/**
 * Builds the dive between the pages, paused at its first frame (which looks like the old page at rest). The style is
 * the stored setting's; a push moves it with `seek`, a commit or a click goes on with `play`, a push let go early with
 * `runBack`, and a new page that replaces the arriving one (the live page taking over from its preview) with
 * `restage`. Only `end` puts it away.
 */
export function stageDive(pages: DivePages, settings: DiveSettings = currentSettings()): StagedDive {
    let tile = findTile(pages, toView());
    let rig = buildRig(pages, settings, tile);
    let rate = 1;
    let isRunning = false;
    let isEnded = false;
    let frame = 0;

    // Resolves when the animations in `pick()` have finished or been cancelled; a restage swaps them, and then it waits for the new ones.
    const settled = async (pick: () => Animation[]): Promise<void> => {
        for (;;) {
            const current = rig;

            await Promise.all(pick().map((animation) => animation.finished)).catch(() => undefined);

            if (isEnded || current === rig) return;
        }
    };

    return {
        seek(progress) {
            if (isEnded) return;

            const time = Math.max(0, Math.min(1, progress)) * (settings.followTo / 100) * toDuration(pages.way, settings);

            for (const animation of rig.animations) animation.currentTime = time;
        },

        play() {
            if (isEnded) return Promise.resolve();

            isRunning = true;

            for (const animation of rig.animations) animation.play();

            return settled(() => rig.animations);
        },

        runBack() {
            if (isEnded) return Promise.resolve();

            const moving = rig.animations.filter((animation) => Number(animation.currentTime) > 0);

            rate = -RUN_BACK_RATE;
            isRunning = true;

            for (const animation of moving) {
                animation.playbackRate = rate;
                animation.play();
            }

            return settled(() => moving);
        },

        restage(next) {
            if (isEnded) return;

            const time = Number(rig.lead.currentTime ?? 0);
            // A playing dive keeps its clock: the new animations are given the start time that puts them at `time` now, so they
            // do not wait a frame or two to start (as a plain `play()` does) while the old ones had already been going.
            const clock = document.timeline.currentTime;
            const startedAt = isRunning && typeof clock === 'number' ? clock - time / rate : undefined;

            rig.release();
            // Going up, the tile is on the arriving page, which only now is the real one.
            const staged = { ...pages, arriving: next };

            tile = pages.way === 'in' ? tile : findTile(staged, toView());
            rig = buildRig(staged, settings, tile);

            for (const animation of rig.animations) {
                animation.currentTime = time;
                animation.playbackRate = rate;

                if (!isRunning) continue;

                if (typeof startedAt === 'number') animation.startTime = startedAt;
                else animation.play();
            }

            // The router moves the scroll position after the page has mounted, and the origin follows it.
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => rig.settle());
        },

        end() {
            if (isEnded) return;

            isEnded = true;
            cancelAnimationFrame(frame);
            rig.release();
        },
    };
}
