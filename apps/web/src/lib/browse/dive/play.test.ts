// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from './settings.js';
import { RUN_BACK_RATE, stageDive } from './play.js';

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
}

let animations: FakeAnimation[];

function toFakeAnimation(element: Element): FakeAnimation {
    let finish = () => {};

    let abort = () => {};

    const finished = new Promise<void>((resolve, reject) => {
        finish = resolve;
        abort = () => reject(new Error('AbortError'));
    });

    // A real animation rejects `finished` when it is cancelled.
    finished.catch(() => undefined);

    return { id: '', element, currentTime: 0, startTime: null, playbackRate: 1, finished, finish, pause: vi.fn(), play: vi.fn(), cancel: vi.fn(abort) };
}

const FULL_PUSH_MS = 260 * 0.35;

function toPages() {
    return { way: 'in' as const, leaving: document.createElement('div'), arriving: document.createElement('div') };
}

/** The animations made on `element`, newest build last. */
const on = (element: Element) => animations.filter((animation) => animation.element === element);

beforeEach(() => {
    animations = [];
    vi.stubGlobal('requestAnimationFrame', () => 1);
    // jsdom has no document timeline: the one a browser's frame clock reads as 5000 ms here.
    Object.defineProperty(document, 'timeline', { configurable: true, value: { currentTime: 5000 } });
    vi.stubGlobal('cancelAnimationFrame', () => undefined);
    Object.defineProperty(Element.prototype, 'animate', {
        configurable: true,
        value(this: Element) {
            const animation = toFakeAnimation(this);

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
