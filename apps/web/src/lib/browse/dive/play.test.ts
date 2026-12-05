// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from './settings.js';
import { RUN_BACK_RATE, stageDive } from './play.js';
import { PRESETS, toPresetSettings } from './rig/presets.js';
import { STYLES } from './styles/index.js';

/** What `requestAnimationFrame` calls back. */
type FrameCallback = Parameters<typeof requestAnimationFrame>[0];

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
    document.body.replaceChildren();
    Reflect.deleteProperty(Element.prototype, 'animate');
    Reflect.deleteProperty(document, 'timeline');
    vi.unstubAllGlobals();
});

describe('stageDive', () => {
    it('builds four animations paused at the first frame, under ids that name the style and the part', () => {
        stageDive(toPages(), DEFAULT_SETTINGS);

        expect(animations.map((animation) => animation.id).sort()).toEqual([
            'dive:swap:child-opacity',
            'dive:swap:child-transform',
            'dive:swap:parent-opacity',
            'dive:swap:parent-transform',
        ]);
        expect(animations.every((animation) => animation.pause.mock.calls.length === 1 && animation.currentTime === 0)).toBe(true);
    });

    it('seeks a push to its share of the first 35% of the time, and not past either end', () => {
        const staged = stageDive(toPages(), DEFAULT_SETTINGS);

        staged.seek(0.5);
        expect(animations.every((animation) => animation.currentTime === FULL_PUSH_MS / 2)).toBe(true);

        staged.seek(4);
        expect(animations.every((animation) => animation.currentTime === FULL_PUSH_MS)).toBe(true);

        staged.seek(-1);
        expect(animations.every((animation) => animation.currentTime === 0)).toBe(true);
    });

    it('plays on from where it is and resolves when everything has finished', async () => {
        const staged = stageDive(toPages(), DEFAULT_SETTINGS);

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
        const staged = stageDive(toPages(), DEFAULT_SETTINGS);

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
            const staged = stageDive(toPages(), DEFAULT_SETTINGS);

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
            const staged = stageDive(toPages(), DEFAULT_SETTINGS);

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
        const staged = stageDive(pages, DEFAULT_SETTINGS);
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
        const staged = stageDive(toPages(), DEFAULT_SETTINGS);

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
        const staged = stageDive(toPages(), DEFAULT_SETTINGS);

        staged.seek(0.5);
        staged.restage(document.createElement('div'));

        const held = animations.slice(4);

        expect(held.every((animation) => animation.currentTime === FULL_PUSH_MS / 2 && animation.play.mock.calls.length === 0)).toBe(true);
        expect(held.every((animation) => animation.playbackRate === 1)).toBe(true);
    });

    it('puts everything back when it ends, and does nothing the second time', () => {
        const pages = toPages();
        const staged = stageDive(pages, DEFAULT_SETTINGS);

        expect(pages.leaving.style.transformOrigin).not.toBe('');

        staged.end();

        expect(animations.every((animation) => animation.cancel.mock.calls.length === 1)).toBe(true);
        expect(pages.leaving.style.transformOrigin).toBe('');
        expect(pages.arriving.style.transformOrigin).toBe('');
        expect(pages.leaving.hasAttribute('style')).toBe(false);
        expect(pages.arriving.hasAttribute('style')).toBe(false);

        staged.end();
        staged.seek(1);

        expect(animations.every((animation) => animation.cancel.mock.calls.length === 1)).toBe(true);
        expect(animations.every((animation) => animation.currentTime === 0)).toBe(true);
    });

    it('settles a play and a run back that were waiting when it ends', async () => {
        const staged = stageDive(toPages(), DEFAULT_SETTINGS);
        const playing = staged.play();

        staged.end();

        await expect(playing).resolves.toBeUndefined();
    });

    it('plays the settings it is given', () => {
        const staged = stageDive(toPages(), { ...DEFAULT_SETTINGS, followTo: 70 });

        staged.seek(1);

        expect(animations.every((animation) => animation.currentTime === 260 * 0.7)).toBe(true);
    });
});

describe('a style anchored to the folder, on pages that are still drawing', () => {
    it('starts when the page it was waiting for has shown its content, and does not wait on the frames it had been looking for', async () => {
        // Going up: the parent is a stand-in with no content until the live page arrives.
        const pages = { way: 'up' as const, leaving: document.createElement('div'), arriving: document.createElement('div'), folderId: 'folder-1' };
        const staged = stageDive(pages, { ...DEFAULT_SETTINGS, style: 'open' });
        const live = document.createElement('div');

        live.innerHTML = '<a data-folder-id="other"></a>';
        staged.restage(live);

        void staged.play();
        await Promise.resolve();
        await Promise.resolve();

        // No tile is on screen (nothing has a size here), so `swap` plays, and it plays now.
        expect(animations.filter((animation) => animation.id.startsWith('dive:swap:') && animation.play.mock.calls.length > 0).length).toBeGreaterThan(0);
    });
});

describe('a push going up while the page it is going to is still drawing its tiles', () => {
    it('does not move the dive until the tile is there, so it plays the style it was meant to and does not step', () => {
        const frames: FrameCallback[] = [];

        vi.stubGlobal('requestAnimationFrame', (frame: FrameCallback) => frames.push(frame));

        const parent = document.createElement('div');
        const child = document.createElement('div');

        document.body.append(parent, child);
        place(document.documentElement, 0, 0, 1400, 900);

        const staged = stageDive({ way: 'up', leaving: child, arriving: parent, folderId: 'f1' }, toPresetSettings(PRESETS[2]!, 1));

        staged.seek(0.5);

        // Nothing has been drawn yet that the style could be anchored to: the animations are where they began.
        expect(animations.every((animation) => animation.currentTime === 0)).toBe(true);

        const tile = document.createElement('a');

        tile.setAttribute('data-folder-id', 'f1');
        place(tile, 300, 200, 160, 220);
        parent.append(tile);
        frames.splice(0).forEach((frame) => frame(0));
        frames.splice(0).forEach((frame) => frame(16));

        const built = animations.filter((animation) => animation.id.startsWith('dive:open:') && animation.cancel.mock.calls.length === 0);

        expect(built.length).toBeGreaterThan(0);
        expect(built.some((animation) => animation.currentTime > 0)).toBe(true);
    });

    it('closes the gap to the fingers over a few frames once the tile is there, instead of jumping the dive to them', () => {
        const frames: FrameCallback[] = [];

        vi.stubGlobal('requestAnimationFrame', (frame: FrameCallback) => frames.push(frame));

        const parent = document.createElement('div');
        const child = document.createElement('div');

        document.body.append(parent, child);
        place(document.documentElement, 0, 0, 1400, 900);

        const staged = stageDive({ way: 'up', leaving: child, arriving: parent, folderId: 'f1' }, toPresetSettings(PRESETS[2]!, 1));

        staged.seek(0.5);

        const tile = document.createElement('a');

        tile.setAttribute('data-folder-id', 'f1');
        place(tile, 300, 200, 160, 220);
        parent.append(tile);

        expect(staged.at()).toBe(0);

        const clock = () =>
            Math.max(...animations.filter((animation) => animation.cancel.mock.calls.length === 0).map((animation) => Number(animation.currentTime)));
        const times: number[] = [];

        for (let step = 0; step < 12; step++) {
            frames.splice(0).forEach((frame) => frame(step * 16));
            times.push(clock());
        }

        const steps = times.map((time, index) => time - (times[index - 1] ?? 0));
        const total = times[times.length - 1]!;

        // It gets there, and no single frame covers more than half of it.
        expect(total).toBeGreaterThan(0);
        expect(Math.max(...steps)).toBeLessThan(total * 0.5);
        // It says where it is while it gets there (a still copy that takes over goes on from that, not from the fingers).
        expect(staged.at()).toBeCloseTo(0.5, 1);
    });

    it('moves a dive whose new page is only a stand-in (nothing on screen to wait for) at once', () => {
        const staged = stageDive(
            { way: 'up', leaving: document.createElement('div'), arriving: document.createElement('div'), folderId: 'f1' },
            toPresetSettings(PRESETS[2]!, 1),
        );

        staged.seek(0.5);

        expect(animations.some((animation) => animation.currentTime > 0)).toBe(true);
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

        stageDive(pages, DEFAULT_SETTINGS);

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

function place(element: Element, left: number, top: number, width: number, height: number): void {
    element.getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) });
}

describe('where the tile and the cards are looked at', () => {
    /** A card whose picture is 100 px wide at rest and half of that while its page's content has a dive animation on it (as a scaled page does). */
    function toScaledCard(content: HTMLElement): HTMLElement {
        const picture = document.createElement('div');
        const card = document.createElement('div');

        picture.setAttribute('data-picture-of', 'd1');
        card.setAttribute('data-document-card', '');
        card.append(picture);
        content.append(card);

        picture.getBoundingClientRect = () => {
            const isScaled = animations.some((animation) => animation.element === content && animation.cancel.mock.calls.length === 0);
            const width = isScaled ? 50 : 100;

            return { left: 400, top: 300, width, height: width, right: 400 + width, bottom: 300 + width, x: 400, y: 300, toJSON: () => ({}) };
        };

        return picture;
    }

    it('measures what the pictures fly to with the dive taken off the new page, so the cards are seen at the size they rest at', () => {
        const frames: FrameCallback[] = [];
        const finalWidths: string[] = [];
        const animate = Element.prototype.animate;

        vi.stubGlobal('requestAnimationFrame', (frame: FrameCallback) => frames.push(frame));
        Object.defineProperty(Element.prototype, 'animate', {
            configurable: true,
            value(this: Element, keyframes: Array<{ width?: string }>, options: object) {
                const animation = animate.call(this, keyframes, options) as unknown as FakeAnimation;

                if (keyframes.at(-1)?.width) finalWidths.push(String(keyframes.at(-1)?.width));

                return animation;
            },
        });

        const parent = document.createElement('div');
        const tile = document.createElement('a');
        const pictures = document.createElement('div');
        const cell = document.createElement('div');

        tile.setAttribute('data-folder-id', 'f1');
        pictures.setAttribute('data-tile-pictures', '');
        cell.setAttribute('data-picture-of', 'd1');
        pictures.append(cell);
        tile.append(pictures);
        parent.append(tile);
        document.body.append(parent);
        place(document.documentElement, 0, 0, 1400, 900);
        place(tile, 100, 200, 160, 220);
        place(pictures, 100, 200, 160, 100);
        place(cell, 100, 200, 80, 60);

        const staged = stageDive({ way: 'in', leaving: parent, arriving: document.createElement('div'), folderId: 'f1' }, toPresetSettings(PRESETS[2]!, 1));
        const live = document.createElement('div');
        const content = document.createElement('div');

        content.setAttribute('data-page-content', '');
        live.append(content);
        toScaledCard(content);
        document.body.append(live);

        staged.restage(live);
        frames.splice(0).forEach((frame) => frame(0));

        // The newest flights are the ones the dive now plays; each is built from a look at the page with nothing of the dive on it.
        expect(finalWidths.length).toBeGreaterThan(0);
        expect(finalWidths.every((width) => width === '100px')).toBe(true);
    });
});

describe('a style that is not anchored, when the tile moves after the page has mounted', () => {
    it('keeps the animations it has (the router moving the scroll position only moves the origins), and goes on playing', () => {
        const frames: FrameCallback[] = [];

        vi.stubGlobal('requestAnimationFrame', (frame: FrameCallback) => frames.push(frame));

        const parent = document.createElement('div');
        const tile = document.createElement('a');

        tile.setAttribute('data-folder-id', 'f1');
        parent.append(tile);
        document.body.append(parent);
        place(document.documentElement, 0, 0, 1400, 900);
        place(tile, 100, 200, 160, 220);

        const staged = stageDive(
            { way: 'in', leaving: parent, arriving: document.createElement('div'), folderId: 'f1' },
            { ...DEFAULT_SETTINGS, style: 'swap', origin: 'folder' },
        );
        const live = document.createElement('div');

        document.body.append(live);
        staged.play();
        staged.restage(live);

        const built = animations.length;

        // The scroll position moved the tile.
        place(tile, 100, 140, 160, 220);
        frames.splice(0).forEach((frame) => frame(0));

        expect(animations).toHaveLength(built);
        expect(animations.slice(built - 4).every((animation) => animation.cancel.mock.calls.length === 0)).toBe(true);
    });
});

describe('an anchored dive with pictures in the air', () => {
    /** A parent page with the folder's tile (one picture), and a live page with the card that shows the same document. */
    function toPagesWithPictures() {
        const parent = document.createElement('div');
        const tile = document.createElement('a');
        const pictures = document.createElement('div');
        const cell = document.createElement('div');
        const live = document.createElement('div');
        const content = document.createElement('div');
        const card = document.createElement('div');
        const cardPicture = document.createElement('div');

        tile.setAttribute('data-folder-id', 'f1');
        pictures.setAttribute('data-tile-pictures', '');
        cell.setAttribute('data-picture-of', 'd1');
        pictures.append(cell);
        tile.append(pictures);
        parent.append(tile);
        content.setAttribute('data-page-content', '');
        card.setAttribute('data-document-card', '');
        cardPicture.setAttribute('data-picture-of', 'd1');
        card.append(cardPicture);
        content.append(card);
        live.append(content);
        document.body.append(parent, live);

        place(document.documentElement, 0, 0, 1400, 900);
        place(tile, 100, 200, 160, 220);
        place(pictures, 100, 200, 160, 100);
        place(cell, 100, 200, 80, 60);
        place(live, 0, 0, 1400, 900);
        place(card, 400, 300, 200, 220);
        place(cardPicture, 400, 300, 200, 150);

        return { parent, live, cell, cardPicture };
    }

    it('leaves no stage, copy, hidden picture or inline style behind when it ends, and ends once however often it is told to', () => {
        const frames: FrameCallback[] = [];

        vi.stubGlobal('requestAnimationFrame', (frame: FrameCallback) => frames.push(frame));

        const { parent, live, cell, cardPicture } = toPagesWithPictures();
        const parentBefore = parent.outerHTML;
        const staged = stageDive({ way: 'in', leaving: parent, arriving: live, folderId: 'f1' }, toPresetSettings(PRESETS[2]!, 1));

        frames.splice(0).forEach((frame) => frame(0));

        const ids = animations.map((animation) => animation.id);

        expect(ids).toContain('dive:open:fly-0');
        expect(document.querySelectorAll('[data-dive-stage]')).toHaveLength(1);
        expect(cell.style.visibility).toBe('hidden');
        expect(cardPicture.style.visibility).toBe('hidden');

        staged.end();
        staged.end();

        expect(document.querySelectorAll('[data-dive-stage]')).toHaveLength(0);
        expect(cell.style.visibility).toBe('');
        expect(cardPicture.style.visibility).toBe('');
        expect(live.hasAttribute('style')).toBe(false);
        expect(parent.outerHTML).toBe(parentBefore);
        expect(document.body.children).toHaveLength(2);
    });

    it('keeps every picture flying when a rebuild mid-flight finds a card gone: each goes on to its last box, and no still copy comes back at the tile', () => {
        const { parent, live, cell, cardPicture } = toPagesWithPictures();
        const settings = toPresetSettings(PRESETS[2]!, 1);
        const staged = stageDive({ way: 'in', leaving: parent, arriving: live, folderId: 'f1' }, settings);

        staged.seek(0.5);

        const card = live.querySelector('[data-document-card]');

        // The hand-over to the live page timed out before it drew its cards again.
        card?.remove();
        staged.restage(live);

        const ids = animations.filter((animation) => animation.cancel.mock.calls.length === 0).map((animation) => animation.id);

        expect(ids).toContain('dive:open:fly-0');
        expect(ids).not.toContain('dive:open:still');
        expect(cell.style.visibility).toBe('hidden');
        // The card that is gone is still the one it flies to, so it is still hidden if it comes back.
        expect(cardPicture.style.visibility).toBe('hidden');

        staged.end();

        expect(cell.style.visibility).toBe('');
    });

    /** The live page shows the document only as a cell of a subfolder's tile: no card of its own. */
    function toPagesWithSubfolder(cells: string[]) {
        const pages = toPagesWithPictures();
        const folder = document.createElement('a');
        const pictures = document.createElement('div');
        const subCells = cells.map((id) => {
            const subCell = document.createElement('div');

            subCell.setAttribute('data-picture-of', id);
            pictures.append(subCell);

            return subCell;
        });

        pages.live.querySelector('[data-document-card]')?.remove();
        folder.setAttribute('data-folder-id', 'sub');
        pictures.setAttribute('data-tile-pictures', '');
        folder.append(pictures);
        pages.live.querySelector('[data-page-content]')?.append(folder);
        place(folder, 400, 300, 200, 220);
        place(pictures, 400, 300, 200, 150);
        subCells.forEach((subCell, index) => place(subCell, 400 + index * 100, 300, 100, 150));

        return { ...pages, subCells };
    }

    it("flies a picture to the cell of a subfolder's tile that shows the same document, hidden while it flies and shown at the end", () => {
        const { parent, live, cell, subCells } = toPagesWithSubfolder(['d1']);
        const staged = stageDive({ way: 'in', leaving: parent, arriving: live, folderId: 'f1' }, toPresetSettings(PRESETS[2]!, 1));
        const ids = animations.map((animation) => animation.id);

        expect(ids).toContain('dive:open:fly-0');
        expect(ids).not.toContain('dive:open:still');
        expect(cell.style.visibility).toBe('hidden');
        expect(subCells[0]?.style.visibility).toBe('hidden');

        staged.end();

        expect(cell.style.visibility).toBe('');
        expect(subCells[0]?.style.visibility).toBe('');
    });

    it('still flies all of the pictures or none when a subfolder shows only some of them', () => {
        const { parent, live, cell } = toPagesWithSubfolder(['d2']);
        const frames: FrameCallback[] = [];

        vi.stubGlobal('requestAnimationFrame', (frame: FrameCallback) => frames.push(frame));

        // The tile has a second picture (d2) that the subfolder shows, but d1 is shown nowhere on the new page.
        const second = document.createElement('div');

        second.setAttribute('data-picture-of', 'd2');
        cell.after(second);
        place(second, 180, 200, 80, 60);
        stageDive({ way: 'in', leaving: parent, arriving: live, folderId: 'f1' }, toPresetSettings(PRESETS[2]!, 1));
        frames.splice(0).forEach((frame) => frame(0));
        frames.splice(0).forEach((frame) => frame(300));

        const ids = animations.filter((animation) => animation.cancel.mock.calls.length === 0).map((animation) => animation.id);

        expect(ids.some((id) => id.startsWith('dive:open:fly-'))).toBe(false);
        expect(ids).toContain('dive:open:still');
    });

    /** Runs `count` frames 16 ms apart, the way a browser paints while the router mounts the new page. */
    function runFrames(frames: FrameCallback[], count: number): void {
        for (let step = 0; step < count; step++) frames.splice(0).forEach((frame) => frame(step * 16));
    }

    const playing = () => animations.filter((animation) => animation.cancel.mock.calls.length === 0).map((animation) => animation.id);

    it('going up, does not give up on the style while the page it arrives on has not mounted, however many frames are painted', () => {
        const frames: FrameCallback[] = [];

        vi.stubGlobal('requestAnimationFrame', (frame: FrameCallback) => frames.push(frame));

        const { parent, live } = toPagesWithPictures();
        const staged = stageDive({ way: 'up', leaving: live, arriving: document.createElement('div'), folderId: 'f1' }, toPresetSettings(PRESETS[2]!, 1));

        // A second of frames (well past what a short wait allows) on a stand-in that is not on screen.
        runFrames(frames, 60);
        staged.restage(parent);
        runFrames(frames, 3);

        expect(playing().length).toBeGreaterThan(0);
        expect(playing().every((id) => id.startsWith('dive:open:'))).toBe(true);
        expect(playing()).toContain('dive:open:fly-0');
    });

    it('going in, does not fade the pictures while the page it arrives on has not mounted, however many frames are painted', () => {
        const frames: FrameCallback[] = [];

        vi.stubGlobal('requestAnimationFrame', (frame: FrameCallback) => frames.push(frame));

        const { parent, live } = toPagesWithPictures();
        const staged = stageDive({ way: 'in', leaving: parent, arriving: document.createElement('div'), folderId: 'f1' }, toPresetSettings(PRESETS[2]!, 1));

        runFrames(frames, 60);
        staged.restage(live);
        runFrames(frames, 3);

        expect(playing()).toContain('dive:open:fly-0');
    });

    it('still stops waiting for a page that is on screen but never shows its cards, after a short time and not a number of frames', () => {
        const frames: FrameCallback[] = [];

        vi.stubGlobal('requestAnimationFrame', (frame: FrameCallback) => frames.push(frame));

        const { parent, live } = toPagesWithPictures();

        // The arriving page is there but has no card for the tile's picture.
        live.querySelector('[data-document-card]')?.remove();

        stageDive({ way: 'in', leaving: parent, arriving: live, folderId: 'f1' }, toPresetSettings(PRESETS[2]!, 1));

        // 14 frames of a 120 Hz display are not 200 ms yet: it is still looking.
        for (let step = 0; step < 14; step++) frames.splice(0).forEach((frame) => frame(step * 8.3));

        expect(frames).toHaveLength(1);

        // 200 ms after the first look it plays with what there is.
        frames.splice(0).forEach((frame) => frame(250));

        expect(frames).toHaveLength(0);
    });
});
