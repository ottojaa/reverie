// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from './settings.js';
import { RUN_BACK_RATE, stageDive } from './play.js';
import { STYLES } from './styles/index.js';

interface FakeAnimation {
    id: string;
    element: Element;
    currentTime: number;
    startTime: number | null;
    playbackRate: number;
    finished: Promise<void>;
    finish: () => void;
    pause: ReturnType<typeof vi.fn>;
    play: ReturnType<typeof vi.fn>;
    cancel: ReturnType<typeof vi.fn>;
    effect: { getComputedTiming: () => { endTime: number; progress: number } };
}

let animations: FakeAnimation[];

/** The easing the fakes report their progress through: the identity (no easing) unless a test sets one. */
let curve: (share: number) => number = (share) => share;

/**
 * An animation of `endTime` ms: what a real one reports of its timing. Progress is `curve` of the time share; a reversed
 * animation runs the share backwards first, as the spec's directed progress does, and then eases it.
 */
function toFakeAnimation(element: Element, endTime = 260, isReverse = false): FakeAnimation {
    let finish = () => {};

    let abort = () => {};

    const finished = new Promise<void>((resolve, reject) => {
        finish = resolve;
        abort = () => reject(new Error('AbortError'));
    });

    // A real animation rejects `finished` when it is cancelled.
    finished.catch(() => undefined);

    const animation: FakeAnimation = {
        id: '',
        element,
        currentTime: 0,
        startTime: null,
        playbackRate: 1,
        finished,
        finish,
        pause: vi.fn(),
        play: vi.fn(),
        cancel: vi.fn(abort),
        effect: {
            getComputedTiming: () => {
                const share = Math.min(1, Math.max(0, animation.currentTime / endTime));

                return { endTime, progress: curve(isReverse ? 1 - share : share) };
            },
        },
    };

    return animation;
}

const FULL_PUSH_MS = 260 * 0.35;

function toPages() {
    return { way: 'in' as const, leaving: document.createElement('div'), arriving: document.createElement('div') };
}

/** The animations made on `element`, newest build last. */
const on = (element: Element) => animations.filter((animation) => animation.element === element);

beforeEach(() => {
    animations = [];
    curve = (share) => share;
    vi.stubGlobal('requestAnimationFrame', () => 1);
    // jsdom has no document timeline: the one a browser's frame clock reads as 5000 ms here.
    Object.defineProperty(document, 'timeline', { configurable: true, value: { currentTime: 5000 } });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    Object.defineProperty(Element.prototype, 'animate', {
        configurable: true,
        value(this: Element, _keyframes: unknown, options: { duration: number; delay?: number; direction?: string }) {
            const animation = toFakeAnimation(this, options.duration + (options.delay ?? 0), options.direction === 'reverse');

            animations.push(animation);

            return animation;
        },
    });
});

afterEach(() => {
    Reflect.deleteProperty(Element.prototype, 'animate');
    Reflect.deleteProperty(document, 'timeline');
    vi.unstubAllGlobals();
});

describe('stageDive', () => {
    it('builds four animations paused at the first frame, under ids that name the style and the part', () => {
        stageDive(toPages());

        expect(animations.map((animation) => animation.id).sort()).toEqual([
            'dive:swap:child-opacity',
            'dive:swap:child-transform',
            'dive:swap:parent-opacity',
            'dive:swap:parent-transform',
        ]);
        expect(animations.every((animation) => animation.pause.mock.calls.length === 1 && animation.currentTime === 0)).toBe(true);
    });

    it('seeks a push to its share of the first 35% of the time, and not past either end', () => {
        const staged = stageDive(toPages());

        staged.seek(0.5);
        expect(animations.every((animation) => animation.currentTime === FULL_PUSH_MS / 2)).toBe(true);

        staged.seek(4);
        expect(animations.every((animation) => animation.currentTime === FULL_PUSH_MS)).toBe(true);

        staged.seek(-1);
        expect(animations.every((animation) => animation.currentTime === 0)).toBe(true);
    });

    it('plays on from where it is and resolves when everything has finished', async () => {
        const staged = stageDive(toPages());

        staged.seek(0.5);

        const done = vi.fn();
        const playing = staged.play().then(done);

        expect(animations.every((animation) => animation.play.mock.calls.length === 1)).toBe(true);
        expect(animations.every((animation) => animation.currentTime === FULL_PUSH_MS / 2)).toBe(true);

        await Promise.resolve();
        expect(done).not.toHaveBeenCalled();

        animations.forEach((animation) => animation.finish());
        await playing;

        expect(done).toHaveBeenCalled();
    });

    it('runs back 1.5 times as fast, only what has moved, and resolves when it is back', async () => {
        const staged = stageDive(toPages());

        staged.seek(0.5);
        animations[1]!.currentTime = 0;

        const back = staged.runBack();
        const moved = animations.filter((animation) => animation.currentTime > 0);

        expect(RUN_BACK_RATE).toBe(1.5);
        expect(moved).toHaveLength(3);
        expect(moved.every((animation) => animation.playbackRate === -RUN_BACK_RATE && animation.play.mock.calls.length === 1)).toBe(true);
        expect(animations[1]!.play).not.toHaveBeenCalled();

        moved.forEach((animation) => animation.finish());
        await back;
    });

    it('resolves a run back from the clocks when the browser never reports the end of an animation', async () => {
        vi.useFakeTimers();

        try {
            const staged = stageDive(toPages());

            staged.seek(1);

            const done = vi.fn();
            const back = staged.runBack().then(done);

            // The browser never settles `finished`; the animations' own clocks arrive at the start.
            animations.forEach((animation) => (animation.currentTime = 0));
            await vi.advanceTimersByTimeAsync(1000);
            await back;

            expect(done).toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('keeps waiting on a dive whose clocks have not reached the end, however long that takes', async () => {
        vi.useFakeTimers();

        try {
            const staged = stageDive(toPages());

            staged.seek(0.5);

            const done = vi.fn();

            void staged.play().then(done);
            await vi.advanceTimersByTimeAsync(5000);

            expect(done).not.toHaveBeenCalled();

            animations.forEach((animation) => animation.finish());
            await vi.advanceTimersByTimeAsync(0);

            expect(done).toHaveBeenCalled();
        } finally {
            vi.useRealTimers();
        }
    });

    it('restages onto a new page at the same time, still playing', () => {
        const pages = toPages();
        const staged = stageDive(pages);
        const live = document.createElement('div');

        staged.seek(0.5);
        staged.play();

        const before = [...animations];

        staged.restage(live);

        expect(before.every((animation) => animation.cancel.mock.calls.length === 1)).toBe(true);

        const after = animations.slice(before.length);

        expect(after).toHaveLength(4);
        // Already going: each starts at the moment that puts it at the old time now, with no wait for a frame to start it.
        expect(after.every((animation) => animation.currentTime === FULL_PUSH_MS / 2 && animation.startTime === 5000 - FULL_PUSH_MS / 2)).toBe(true);
        expect(after.every((animation) => animation.play.mock.calls.length === 0)).toBe(true);
        expect(on(live)).toHaveLength(2);
        expect(on(pages.arriving).every((animation) => before.includes(animation))).toBe(true);
    });

    it('does not start a dive again that had already reached its end when the live page takes over', () => {
        const staged = stageDive(toPages());

        staged.play();
        // The dive ran to its end on the preview while the live page was not ready.
        animations.forEach((animation) => (animation.currentTime = 260));

        const before = animations.length;

        staged.restage(document.createElement('div'));

        const after = animations.slice(before);

        after.forEach((animation) => (animation.finish = vi.fn(animation.finish)));
        staged.play();

        expect(after).toHaveLength(4);
        expect(after.every((animation) => animation.currentTime === 260)).toBe(true);
        // `play()` on an animation at its end would take it back to the start and play the whole dive again.
        expect(after.every((animation) => animation.play.mock.calls.length === 0)).toBe(true);
        expect(after.every((animation) => vi.mocked(animation.finish).mock.calls.length === 1)).toBe(true);
    });

    it('restages paused when it was held, and keeps a run back going backwards', () => {
        const staged = stageDive(toPages());

        staged.seek(0.5);
        staged.restage(document.createElement('div'));

        const held = animations.slice(4);

        expect(held.every((animation) => animation.currentTime === FULL_PUSH_MS / 2 && animation.play.mock.calls.length === 0)).toBe(true);
        expect(held.every((animation) => animation.playbackRate === 1)).toBe(true);
    });

    it('puts everything back when it ends, and does nothing the second time', () => {
        const pages = toPages();
        const staged = stageDive(pages);

        expect(pages.leaving.style.transformOrigin).not.toBe('');

        staged.end();

        expect(animations.every((animation) => animation.cancel.mock.calls.length === 1)).toBe(true);
        expect(pages.leaving.style.transformOrigin).toBe('');
        expect(pages.arriving.style.transformOrigin).toBe('');

        staged.end();
        staged.seek(1);

        expect(animations.every((animation) => animation.cancel.mock.calls.length === 1)).toBe(true);
        expect(animations.every((animation) => animation.currentTime === 0)).toBe(true);
    });

    it('settles a play and a run back that were waiting when it ends', async () => {
        const staged = stageDive(toPages());
        const playing = staged.play();

        staged.end();

        await expect(playing).resolves.toBeUndefined();
    });

    it('uses the default settings when none are given and the ones it is given otherwise', () => {
        const staged = stageDive(toPages(), { ...DEFAULT_SETTINGS, followTo: 70 });

        staged.seek(1);

        expect(animations.every((animation) => animation.currentTime === 260 * 0.7)).toBe(true);
    });
});

describe('seeking by the clock (swap and through)', () => {
    it("is a share of the longest animation's end, a delay counted: through ends at inDelay + inMs", () => {
        const staged = stageDive(toPages(), { ...DEFAULT_SETTINGS, style: 'through', outMs: 110, inDelay: 60, inMs: 240 });

        staged.seek(1);

        expect(animations.map((animation) => animation.id).sort()).toEqual(['dive:through:in', 'dive:through:out']);
        expect(animations.every((animation) => animation.currentTime === 300 * 0.35)).toBe(true);
    });

    it('leaves swap on its duration', () => {
        const staged = stageDive(toPages(), { ...DEFAULT_SETTINGS, duration: 320, followTo: 70 });

        staged.seek(0.5);

        expect(animations.every((animation) => animation.currentTime === 320 * 0.35)).toBe(true);
    });
});

describe('seeking zoom by the move it has made (a share of the eased move, not of the time)', () => {
    const zoom = { ...DEFAULT_SETTINGS, style: 'zoom', duration: 400 };

    it('finds the time at which the lead has covered the share: a curve that starts slowly takes longer to get there', () => {
        curve = (share) => share * share;

        const staged = stageDive(toPages(), zoom);

        staged.seek(1);

        // 35% of the move is covered when the share of the time squared is .35.
        for (const animation of animations) expect(animation.currentTime).toBeCloseTo(Math.sqrt(0.35) * 400, 1);

        staged.seek(0.5);

        for (const animation of animations) expect(animation.currentTime).toBeCloseTo(Math.sqrt(0.175) * 400, 1);
    });

    it('is the time share itself for a linear easing', () => {
        const staged = stageDive(toPages(), zoom);

        staged.seek(1);

        for (const animation of animations) expect(animation.currentTime).toBeCloseTo(0.35 * 400, 1);
    });

    it('goes up over the move left of the progress, since the animations play in reverse', () => {
        curve = (share) => share * share;

        const staged = stageDive({ ...toPages(), way: 'up' }, { ...zoom, returnPct: 50 });

        staged.seek(1);

        // Reversed, the move covered is 1 - curve(1 - time share) = .35, so the time share is 1 - sqrt(.65) of 200 ms.
        for (const animation of animations) expect(animation.currentTime).toBeCloseTo((1 - Math.sqrt(0.65)) * 200, 1);
    });

    it('does not go past either end of the move', () => {
        const staged = stageDive(toPages(), { ...zoom, followTo: 100 });

        staged.seek(5);
        for (const animation of animations) expect(animation.currentTime).toBeCloseTo(400, 1);

        staged.seek(-1);
        for (const animation of animations) expect(animation.currentTime).toBeCloseTo(0, 1);
    });
});

describe('playback speed', () => {
    it('scales every animation of the dive, and the run back is 1.5 times that', () => {
        const staged = stageDive(toPages(), { ...DEFAULT_SETTINGS, rate: 0.1 });

        expect(animations.every((animation) => animation.playbackRate === 0.1)).toBe(true);

        staged.seek(1);
        staged.runBack();

        expect(animations.every((animation) => animation.playbackRate === -0.15000000000000002)).toBe(true);
    });

    it('is carried onto the animations a restage builds', () => {
        const staged = stageDive(toPages(), { ...DEFAULT_SETTINGS, rate: 0.25 });

        staged.restage(document.createElement('div'));

        expect(animations.slice(4).every((animation) => animation.playbackRate === 0.25)).toBe(true);
    });
});

describe('which page is drawn in front', () => {
    const zoom = { ...DEFAULT_SETTINGS, style: 'zoom' };

    it('leaves swap alone: the old page stays over the new one', () => {
        const pages = toPages();

        stageDive(pages);

        expect(pages.arriving.style.zIndex).toBe('');
        expect(pages.arriving.style.position).toBe('');
    });

    it('raises the arriving live page over the copy of the old one going in, and puts it back when the dive ends', () => {
        const pages = toPages();
        const staged = stageDive(pages, zoom);

        expect(pages.arriving.style.position).toBe('relative');
        expect(pages.arriving.style.zIndex).toBe('11');

        staged.end();

        expect(pages.arriving.style.position).toBe('');
        expect(pages.arriving.style.zIndex).toBe('');
    });

    it("raises the preview's box instead when the arriving page is a preview", () => {
        const preview = document.createElement('div');
        const page = document.createElement('div');

        preview.setAttribute('data-dive-preview', '');
        preview.append(page);

        const staged = stageDive({ ...toPages(), arriving: page }, zoom);

        expect(preview.style.zIndex).toBe('11');
        expect(page.style.zIndex).toBe('');

        staged.end();

        expect(preview.style.zIndex).toBe('');
    });

    it('moves the raise to the live page when a restage swaps it for the preview, and puts the old one back', () => {
        const preview = document.createElement('div');
        const page = document.createElement('div');
        const live = document.createElement('div');

        preview.setAttribute('data-dive-preview', '');
        preview.append(page);

        const staged = stageDive({ ...toPages(), arriving: page }, zoom);

        staged.restage(live);

        expect(preview.style.zIndex).toBe('');
        expect(live.style.zIndex).toBe('11');
        expect(live.style.position).toBe('relative');

        staged.end();

        expect(live.style.zIndex).toBe('');
    });

    it('does not raise anything going up, where the page leaving is the child and is already the one in front', () => {
        const pages = { ...toPages(), way: 'up' as const };

        stageDive(pages, zoom);

        expect(pages.arriving.style.zIndex).toBe('');
        expect(pages.leaving.style.zIndex).toBe('');
    });
});

describe('a style that adds elements and styles to the arriving page', () => {
    const probe = 'probe';

    beforeEach(() => {
        STYLES[probe] = {
            build(scene) {
                const mark = document.createElement('i');

                mark.setAttribute('data-probe', '');
                scene.add(mark, scene.arriving);
                scene.style(scene.arriving, { overflow: 'clip' });

                return { animations: [scene.arriving.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 100 })] };
            },
        };
    });

    afterEach(() => {
        Reflect.deleteProperty(STYLES, probe);
    });

    it('has them on the new arriving page after a restage, and none left on the one it replaced', () => {
        const pages = toPages();
        const live = document.createElement('div');
        const staged = stageDive(pages, { ...DEFAULT_SETTINGS, style: probe });

        expect(pages.arriving.querySelector('[data-probe]')).not.toBeNull();
        expect(pages.arriving.style.overflow).toBe('clip');

        staged.restage(live);

        expect(pages.arriving.querySelector('[data-probe]')).toBeNull();
        expect(pages.arriving.style.overflow).toBe('');
        expect(live.querySelector('[data-probe]')).not.toBeNull();
        expect(live.style.overflow).toBe('clip');
    });

    it('leaves nothing behind when the dive ends', () => {
        const pages = toPages();
        const live = document.createElement('div');
        const staged = stageDive(pages, { ...DEFAULT_SETTINGS, style: probe });

        staged.restage(live);
        staged.end();

        expect(live.querySelector('[data-probe]')).toBeNull();
        expect(live.style.overflow).toBe('');
        expect(live.getAttribute('style') ?? '').toBe('');
    });
});
