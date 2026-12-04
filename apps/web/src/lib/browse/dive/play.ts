import { toEasing } from './easing.js';
import { findScroller, toRestingBox, toVisibleArea } from './freeze.js';
import type { DiveSettings } from './defaults.js';
import { currentSettings } from './settings.js';
import { STYLES } from './styles/index.js';
import { swap } from './styles/swap.js';
import type { DivePages, DiveScene, DiveStyle, Point, Rect } from './styles/style.js';
import { waitUpTo } from './wait.js';
import { hasReachedEnd, startOrFinish, toTimeLeft } from './finish.js';

export type { DivePages, DiveWay } from './styles/style.js';

/** A push let go early runs back this much faster than it came. */
export const RUN_BACK_RATE = 1.5;

export interface StagedDive {
    /** Moves to a push's progress, 0 to 1 (how far a full push goes is inside). */
    seek(progress: number): void;
    /** Plays on from wherever it is; resolves at the end. */
    play(): Promise<void>;
    /** Runs back to the first frame, 1.5 times as fast as it plays; resolves when it is there. */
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
    seekBy: NonNullable<DiveStyle['seekBy']>;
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

/** The style the settings name; swap when the name is not a registered one. */
function toStyle(settings: DiveSettings): DiveStyle {
    return STYLES[settings.style] ?? swap;
}

/** How long the dive lasts on its clock: the end of whichever animation ends last (a delay counts). */
function toEnd(animations: Animation[]): number {
    return Math.max(...animations.map((animation) => Number(animation.effect?.getComputedTiming().endTime ?? 0)));
}

/** How many times the search for a move's time halves its range: well under a frame for a long dive. */
const MOVE_SEARCH_STEPS = 14;

/**
 * The time on the clock at which the lead has covered `share` of its eased move, searched for because a soft-landing
 * curve covers most of its distance early. Going up the animations play in reverse, so the move covered is what is left
 * of the progress. Leaves every animation at that time.
 */
function seekMove(rig: Rig, share: number, isUp: boolean): void {
    let low = 0;
    let high = toEnd(rig.animations);
    let time = high * share;

    for (let step = 0; step < MOVE_SEARCH_STEPS; step++) {
        time = (low + high) / 2;
        rig.lead.currentTime = time;

        const progress = rig.lead.effect?.getComputedTiming().progress ?? 1;

        if ((isUp ? 1 - progress : progress) < share) low = time;
        else high = time;
    }

    for (const animation of rig.animations) animation.currentTime = time;
}

/** Above the frozen copy of the old page (10) and the preview (9), below the selection bar (20) and the upload button (30). */
const RAISED_Z_INDEX = '11';

/**
 * Draws the arriving page over the copy of the old one. The preview is a fixed box of its own, so that box is raised; the
 * live page is raised in place (no ancestor up to the document makes a stacking context, so its z-index meets the copy's).
 */
function raise(arriving: HTMLElement, style: DiveScene['style']): void {
    const preview = arriving.closest<HTMLElement>('[data-dive-preview]');

    if (preview) return style(preview, { zIndex: RAISED_Z_INDEX });

    style(arriving, { position: 'relative', zIndex: RAISED_Z_INDEX });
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
    const diveStyle = toStyle(settings);

    if (diveStyle.front === 'child' && pages.way === 'in') raise(pages.arriving, style);

    const built = diveStyle.build(scene, settings);

    for (const animation of built.animations) {
        animation.pause();
        animation.playbackRate = settings.rate;
    }

    return {
        animations: built.animations,
        lead: built.lead ?? built.animations[0]!,
        seekBy: diveStyle.seekBy ?? 'time',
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
    let rate = settings.rate;
    let isRunning = false;
    let isEnded = false;
    let frame = 0;

    // Resolves when the animations in `pick()` have finished or been cancelled; a restage swaps them, and then it waits for the new ones.
    // Chromium sometimes never settles `finished` for an animation played backwards to its start (one with a delay and
    // `fill: both`) although its clock is long past it, which would leave a run back's copies up for good: so when the
    // time they have left is gone, the clocks are looked at too.
    const settled = async (pick: () => Animation[]): Promise<void> => {
        for (;;) {
            const current = rig;
            const animations = pick();
            const reported = await waitUpTo(Promise.all(animations.map((animation) => animation.finished)), toTimeLeft(animations));

            if (isEnded) return;

            if (current !== rig) continue;

            if (reported !== undefined || animations.every(hasReachedEnd)) return;
        }
    };

    return {
        seek(progress) {
            if (isEnded) return;

            const share = Math.max(0, Math.min(1, progress)) * (settings.followTo / 100);

            if (rig.seekBy === 'move') return seekMove(rig, share, pages.way === 'up');

            for (const animation of rig.animations) animation.currentTime = share * toEnd(rig.animations);
        },

        play() {
            if (isEnded) return Promise.resolve();

            isRunning = true;

            for (const animation of rig.animations) startOrFinish(animation);

            return settled(() => rig.animations);
        },

        runBack() {
            if (isEnded) return Promise.resolve();

            const moving = rig.animations.filter((animation) => Number(animation.currentTime) > 0);

            rate = -RUN_BACK_RATE * settings.rate;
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
