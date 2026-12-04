import { createAnchoring, type Resolved } from './anchoring.js';
import { createCatchUp, type CatchUp } from './catchUp.js';
import type { DiveSettings } from './defaults.js';
import { buildRig, seekMove, toEnd } from './rig.js';
import { currentSettings } from './settings.js';
import { STYLES } from './styles/index.js';
import { swap } from './styles/swap.js';
import type { DivePages } from './styles/style.js';
import { waitUpTo } from './wait.js';
import { hasReachedEnd, startOrFinish, toTimeLeft } from './finish.js';

export type { DivePages, DiveWay } from './styles/style.js';

/** A push let go early runs back this much faster than it came. */
export const RUN_BACK_RATE = 1.5;

export interface StagedDive {
    /** Moves to a push's progress, 0 to 1 (how far a full push goes is inside). */
    seek(progress: number): void;
    /** The push progress the dive is showing now (0 to 1): behind the fingers while it closes a gap, or while it is kept unseen. */
    at(): number;
    /** Plays on from wherever it is; resolves at the end. */
    play(): Promise<void>;
    /** Runs back to the first frame, 1.5 times as fast as it plays; resolves when it is there. */
    runBack(): Promise<void>;
    /** Rebuilds the same dive on a new arriving element at the same time, playing or paused. */
    restage(arriving: HTMLElement): void;
    /** Cancels everything and puts back whatever the style styled or added; safe to call twice. */
    end(): void;
}

/** A paused animation reports a clock a hair past zero until the pause has taken hold: less than this is still the first frame. */
const MOVED_MS = 1;

/** How long a dive waits for the page that has mounted to show what it is anchored to before it plays with what there is. */
const PENDING_MS = 200;

/**
 * What a rebuild would change, as text. A dive is only built again when this differs (the router moves the scroll position
 * after a page has mounted). The styles that are not anchored are built from nothing the pages move (their origins are
 * re-placed by `settle`), so for them it is only which style plays; for an anchored one it is also where the tile and the
 * area are and where each picture flies from and to.
 */
function toSignature(resolved: Resolved): string {
    const { tile, area, flights } = resolved.facts;
    const isSwap = resolved.style === swap;

    if (!resolved.style.anchored) return JSON.stringify([isSwap]);

    return JSON.stringify([isSwap, tile?.box, tile?.picture, area, flights.map((flight) => [flight.from, flight.to])]);
}

/**
 * Builds the dive between the pages, paused at its first frame (which looks like the old page at rest). The style is
 * the stored setting's; a push moves it with `seek`, a commit or a click goes on with `play`, a push let go early with
 * `runBack`, and a new page that replaces the arriving one (the live page taking over from its preview) with
 * `restage`. Only `end` puts it away.
 */
export function stageDive(pages: DivePages, settings: DiveSettings = currentSettings()): StagedDive {
    const resolve = createAnchoring(STYLES[settings.style] ?? swap, settings);
    let arriving = pages.arriving;
    let resolved = resolve({ ...pages, arriving }, false, false);
    let rig = buildRig(pages, settings, resolved.style, resolved.facts);
    let rate = settings.rate;
    let isRunning = false;
    let isEnded = false;
    let frame = 0;
    let waiting = 0;
    let isReady: Promise<void> | null = null;

    let markReady = () => {};

    // A push that came while the page it is going to was still drawing its cards: kept here, unseen, until the style is known.
    let wanted: number | null = null;
    // The fingers will have moved on while it was kept, so the dive closes that gap over a few frames instead of jumping it.
    let gliding: CatchUp | null = null;
    let shownAt = 0;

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

    const hasMoved = () => Number(rig.lead.currentTime ?? 0) >= MOVED_MS;

    // A page on screen that is still drawing shows its tiles within a frame or two; waiting for them costs less than playing
    // the wrong style. A stand-in that is not on screen has no such moment, so a push there moves the dive at once.
    const isDrawingOnScreen = () => resolved.pending && arriving.isConnected;

    const seekTo = (progress: number) => {
        shownAt = progress;
        const share = Math.max(0, Math.min(1, progress)) * (settings.followTo / 100);

        if (rig.seekBy === 'move') return seekMove(rig, share, pages.way === 'up');

        for (const animation of rig.animations) animation.currentTime = share * toEnd(rig.animations);
    };

    // The push that was kept is applied now that the style is known (or the dive is let go of waiting).
    const applyWanted = () => {
        if (wanted === null) return;

        const progress = wanted;

        wanted = null;
        gliding = createCatchUp(seekTo, () => (gliding = null));
        gliding.to(progress);
    };

    const stopGliding = () => {
        gliding?.cancel();
        gliding = null;
    };

    // Looks at the pages again and builds the dive again from what it sees, at the same time and (when it was going) still going.
    // An anchored dive looks with its own styles off the pages: a card or a tile seen under the dive's scale is not where it
    // will rest. So it is always built again; the others only when something they are built from has moved.
    const rebuild = (force: boolean, always: boolean): void => {
        const moved = hasMoved();
        const time = Number(rig.lead.currentTime ?? 0);
        // A playing dive keeps its clock: the new animations are given the start time that puts them at `time` now, so they
        // do not wait a frame or two to start (as a plain `play()` does) while the old ones had already been going.
        const clock = document.timeline.currentTime;
        const startedAt = isRunning && typeof clock === 'number' ? clock - time / rate : undefined;
        const isAnchored = resolved.style.anchored === true;

        if (isAnchored) rig.release();

        const next = resolve({ ...pages, arriving }, moved, force);
        const before = resolved;

        resolved = next;

        if (!isAnchored && !always && toSignature(next) === toSignature(before) && next.facts.pictures === before.facts.pictures) return;

        rig.release();
        rig = buildRig({ ...pages, arriving }, settings, next.style, next.facts);

        for (const animation of rig.animations) {
            animation.currentTime = time;
            animation.playbackRate = rate;

            if (!isRunning) continue;

            if (typeof startedAt === 'number') animation.startTime = startedAt;
            else animation.play();
        }
    };

    const refresh = (force: boolean): boolean => {
        rebuild(force, false);

        return resolved.pending;
    };

    // While the pages have not shown what the dive is anchored to, looks every frame, for a short time at most. `play`
    // waits for that, so the dive starts as the style it is going to be. The time only runs while the arriving page is
    // on screen: a stand-in that has not mounted yet shows nothing, however long the router takes to mount the page (it
    // renders in a transition, so frames are painted meanwhile), and a choice forced on it could never be taken back.
    // `restage` starts the wait again on the page that did mount.
    const watch = () => {
        cancelAnimationFrame(waiting);

        // Whoever was waiting on the loop that was just cancelled is let go.
        if (isEnded || !resolved.pending) return (applyWanted(), markReady());

        let since: number | null = null;

        const step = (now: number) => {
            if (isEnded) return (applyWanted(), markReady());

            if (!arriving.isConnected) {
                since = null;
                waiting = requestAnimationFrame(step);

                return;
            }

            since ??= now;

            if (refresh(now - since >= PENDING_MS)) {
                waiting = requestAnimationFrame(step);

                return;
            }

            applyWanted();
            markReady();
        };

        isReady ??= new Promise((done) => (markReady = () => (done(), (isReady = null))));
        waiting = requestAnimationFrame(step);
    };

    watch();

    return {
        seek(progress) {
            if (isEnded) return;

            if (gliding) return gliding.to(progress);

            if (!hasMoved() && isDrawingOnScreen()) {
                wanted = progress;

                return;
            }

            wanted = null;
            seekTo(progress);
        },

        at: () => shownAt,

        play() {
            const start = (): Promise<void> => {
                if (isEnded) return Promise.resolve();

                stopGliding();

                isRunning = true;

                for (const animation of rig.animations) startOrFinish(animation);

                return settled(() => rig.animations);
            };

            return isReady ? isReady.then(start) : start();
        },

        runBack() {
            if (isEnded) return Promise.resolve();

            stopGliding();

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

            arriving = next;
            rebuild(false, true);
            // The router moves the scroll position after the page has mounted, and what the dive is anchored to follows it.
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(() => {
                rig.settle();
                refresh(false);
                watch();
            });
            watch();
        },

        end() {
            if (isEnded) return;

            isEnded = true;
            stopGliding();
            cancelAnimationFrame(frame);
            cancelAnimationFrame(waiting);
            markReady();
            rig.release();
        },
    };
}
