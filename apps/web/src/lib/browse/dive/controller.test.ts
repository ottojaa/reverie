// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from './settings.js';
import { SCROLLER_ID } from './freeze.js';
import { READY_TIMEOUT_MS } from './handOver.js';

/** What the controller reads of an `Animation`, with the calls it makes to put one away. */
interface FakeAnimation {
    currentTime: number;
    playbackRate: number;
    finished: Promise<void>;
    pause: () => void;
    play: () => void;
    cancel: () => void;
    effect: { getComputedTiming: () => { endTime: number; progress: number } };
}

type Controller = typeof import('./controller.js');

/** What the preview host is told to show, and whether it can (a page that is not cached has nothing to show). */
const host: { canShow: boolean; shown: number; stillContent: HTMLElement | null } = { canShow: true, shown: 0, stillContent: null };

const ARMED_GUARD_MS = 500;

let animations: FakeAnimation[];
/** What each `animate` call was made on. */
let animated: Element[];
let finishAll: () => void;
let scroller: HTMLElement;

function toFakeAnimation(): FakeAnimation {
    const finished = new Promise<void>((resolve) => {
        const previous = finishAll;

        finishAll = () => {
            previous();
            resolve();
        };
    });

    const animation: FakeAnimation = {
        currentTime: 0,
        playbackRate: 1,
        finished,
        pause: vi.fn(),
        play: vi.fn(),
        cancel: vi.fn(),
        effect: { getComputedTiming: () => ({ endTime: 260, progress: Math.min(1, Math.max(0, animation.currentTime / 260)) }) },
    };

    return animation;
}

function addPage(label: string): HTMLElement {
    const page = document.createElement('div');

    page.textContent = label;
    scroller.append(page);

    return page;
}

function previews(): Element[] {
    return Array.from(document.querySelectorAll('[data-dive-preview]'));
}

function ghosts(): Element[] {
    return Array.from(document.querySelectorAll('[data-dive-ghost]'));
}

/** A page as the browse frame builds it: a header block, then the content a dive moves. */
function addPageWithHeader(label: string): { header: HTMLElement; content: HTMLElement } {
    const host = document.createElement('div');
    const header = document.createElement('div');
    const content = document.createElement('div');

    header.dataset.pageHeader = '';
    header.innerHTML = '<h1>Title</h1>';
    content.textContent = label;
    host.append(header, content);
    scroller.append(host);

    return { header, content };
}

/** A fresh controller (its state is module-level) with a page registered in the scroller. */
async function setup(): Promise<{ controller: Controller; oldPage: HTMLElement }> {
    vi.resetModules();

    const controller = await import('./controller.js');
    const { registerPreviewHost } = await import('./previewHost.js');
    const oldPage = addPage('old');

    registerPreviewHost({
        show() {
            if (!host.canShow) return null;

            const clip = document.createElement('div');
            const content = document.createElement('div');

            clip.dataset.divePreview = '';
            clip.append(content);
            document.body.append(clip);
            host.shown += 1;

            return content;
        },
        freeze() {
            const drawn = previews()[0];

            if (!drawn) return null;

            // A still copy in the same place, as the real host makes one.
            const still = drawn.cloneNode(true) as HTMLElement;

            drawn.remove();
            document.body.append(still);
            host.stillContent = still.firstElementChild as HTMLElement;

            return host.stillContent;
        },
        hide: () => previews().forEach((preview) => preview.remove()),
    });
    controller.registerPage(oldPage);

    return { controller, oldPage };
}

beforeEach(() => {
    vi.useFakeTimers();
    animations = [];
    animated = [];
    host.canShow = true;
    host.shown = 0;
    host.stillContent = null;
    finishAll = () => undefined;
    scroller = document.createElement('div');
    scroller.id = SCROLLER_ID;
    document.body.append(scroller);

    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    Object.defineProperty(document, 'timeline', { configurable: true, value: { currentTime: 5000 } });
    Object.defineProperty(Element.prototype, 'animate', {
        configurable: true,
        value(this: Element) {
            const animation = toFakeAnimation();

            animated.push(this);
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
    vi.useRealTimers();
});

describe('the dive controller puts everything away', () => {
    it('leaves no copy of the old page when the dive has played to its end', async () => {
        const { controller } = await setup();
        const go = vi.fn();

        expect(controller.startDive('in', go, undefined, DEFAULT_SETTINGS)).toBe(true);
        expect(ghosts()).toHaveLength(1);

        const newPage = addPage('new');

        controller.registerPage(newPage);
        finishAll();
        await vi.advanceTimersByTimeAsync(0);

        expect(ghosts()).toHaveLength(0);
        expect(animations.every((animation) => vi.mocked(animation.cancel).mock.calls.length > 0)).toBe(true);
        expect(newPage.style.transformOrigin).toBe('');
        expect(controller.isArmed()).toBe(false);
    });

    it('leaves no copy when another dive or navigation ends the dive in the middle of it', async () => {
        const { controller } = await setup();

        controller.startDive('in', vi.fn(), undefined, DEFAULT_SETTINGS);
        controller.registerPage(addPage('new'));
        controller.endDive();

        expect(ghosts()).toHaveLength(0);
        expect(animations.every((animation) => vi.mocked(animation.cancel).mock.calls.length > 0)).toBe(true);
    });

    it('puts the copy away by itself when the navigation is refused and the new page never comes', async () => {
        const { controller } = await setup();

        controller.startDive('in', vi.fn(), undefined, DEFAULT_SETTINGS);

        expect(ghosts()).toHaveLength(1);
        expect(controller.isArmed()).toBe(true);

        await vi.advanceTimersByTimeAsync(ARMED_GUARD_MS - 1);
        expect(ghosts()).toHaveLength(1);

        await vi.advanceTimersByTimeAsync(1);

        expect(ghosts()).toHaveLength(0);
        expect(controller.isArmed()).toBe(false);
        expect(animations.every((animation) => vi.mocked(animation.cancel).mock.calls.length > 0)).toBe(true);
    });

    it('ends the dive at once for a navigation it did not start, but not for its own', async () => {
        const { controller } = await setup();
        const router = () => controller.noteNavigation(false);

        // The router announces the dive's own navigation from inside `go`.
        controller.startDive('in', router, undefined, DEFAULT_SETTINGS);

        expect(ghosts()).toHaveLength(1);

        router();

        expect(ghosts()).toHaveLength(0);
        expect(controller.isArmed()).toBe(false);
    });
});

describe('the dive never touches the page header', () => {
    it('animates only the content and the copy of it, in a click dive and in a push', async () => {
        vi.resetModules();

        const controller = await import('./controller.js');
        const { header, content } = addPageWithHeader('old');

        controller.registerPage(content);
        expect(controller.holdDive('in', { settings: DEFAULT_SETTINGS })).toBe(true);
        controller.seekDive(0.5);
        controller.commitDive(vi.fn());

        const next = addPageWithHeader('new');

        controller.registerPage(next.content);

        const copy = document.querySelector('[data-dive-ghost]');

        expect(copy?.querySelector('[data-page-header]')).toBeNull();
        expect(copy?.textContent).toBe('old');
        expect(animated.length).toBeGreaterThan(0);

        // The stand-in for a page that has not mounted yet is animated too, but it is never in the document.
        for (const target of animated.filter((element) => element.isConnected)) {
            expect([content, next.content].includes(target as HTMLElement) || copy?.contains(target)).toBe(true);
            expect(header.contains(target) || next.header.contains(target)).toBe(false);
        }
    });
});

describe('a push with a preview puts everything away', () => {
    const push = async () => {
        const { controller, oldPage } = await setup();

        expect(controller.holdDive('in', { settings: DEFAULT_SETTINGS, preview: { kind: 'dashboard', scrollTop: 0 } })).toBe(true);
        controller.seekDive(0.5);

        return { controller, oldPage };
    };

    it('shows the old page as a copy, the preview under it, and hides the live page while held', async () => {
        const { oldPage } = await push();

        expect(ghosts()).toHaveLength(1);
        expect(previews()).toHaveLength(1);
        expect(oldPage.style.opacity).toBe('0');
    });

    it('takes no clicks on the hidden live page while held, but clicks elsewhere reach their targets', async () => {
        const { oldPage } = await push();
        const inside = vi.fn();
        const outside = vi.fn();
        const sidebar = document.createElement('button');
        const tile = document.createElement('button');

        document.body.append(sidebar);
        oldPage.append(tile);
        sidebar.addEventListener('click', outside);
        tile.addEventListener('click', inside);

        tile.click();
        sidebar.click();

        expect(inside).not.toHaveBeenCalled();
        expect(outside).toHaveBeenCalledTimes(1);
    });

    it('leaves nothing behind when let go early: no copy, no preview, no inline style on the page', async () => {
        const { controller, oldPage } = await push();

        controller.releaseDive();
        finishAll();
        await vi.advanceTimersByTimeAsync(0);

        expect(ghosts()).toHaveLength(0);
        expect(previews()).toHaveLength(0);
        expect(oldPage.style.opacity).toBe('');
        expect(oldPage.hasAttribute('style')).toBe(false);
        expect(animations.every((animation) => vi.mocked(animation.cancel).mock.calls.length > 0)).toBe(true);

        oldPage.click();
        expect(controller.isArmed()).toBe(false);
    });

    it('swaps the preview for a still copy before the navigation starts, and the dive goes on on the copy', async () => {
        const { controller } = await push();
        let stillAtNavigation: HTMLElement | null = null;

        controller.commitDive(() => (stillAtNavigation = host.stillContent));

        expect(stillAtNavigation).not.toBeNull();
        expect(previews()).toHaveLength(1);
        expect(animated).toContain(host.stillContent);
    });
    it('hands over to the live page when it mounts and its pictures are there: the preview goes, the copy when the dive ends', async () => {
        const { controller, oldPage } = await push();
        const go = vi.fn();

        controller.commitDive(go);
        expect(go).toHaveBeenCalledTimes(1);
        expect(previews()).toHaveLength(1);

        controller.registerPage(addPage('new'));
        await vi.advanceTimersByTimeAsync(0);

        expect(previews()).toHaveLength(0);
        expect(ghosts()).toHaveLength(1);

        finishAll();
        await vi.advanceTimersByTimeAsync(0);

        expect(ghosts()).toHaveLength(0);
        expect(oldPage.style.opacity).toBe('');
        expect(controller.isArmed()).toBe(false);
    });

    describe('while the live page waits for its pictures', () => {
        /** A page with a loading placeholder in the visible area (jsdom has no layout, so the boxes are given). */
        const mountLoading = (controller: Controller) => {
            const area = { left: 0, top: 0, right: 800, bottom: 600, width: 800, height: 600 } as DOMRect;
            const live = addPage('new');
            const placeholder = document.createElement('div');

            placeholder.className = 'animate-pulse';
            live.append(placeholder);
            Object.defineProperty(scroller, 'clientWidth', { configurable: true, value: 800 });
            Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 600 });
            scroller.getBoundingClientRect = () => area;
            placeholder.getBoundingClientRect = () => area;
            controller.registerPage(live);

            return { live, placeholder };
        };

        it('keeps the preview, and the live page transparent and out of reach, until the placeholders are gone', async () => {
            const { controller } = await push();

            controller.commitDive(vi.fn());

            const { live, placeholder } = mountLoading(controller);

            await vi.advanceTimersByTimeAsync(100);

            expect(previews()).toHaveLength(1);
            expect(live.style.opacity).toBe('0');
            expect(live.style.pointerEvents).toBe('none');

            placeholder.remove();
            await vi.advanceTimersByTimeAsync(50);

            expect(previews()).toHaveLength(0);
            expect(live.style.opacity).toBe('');
            expect(live.style.pointerEvents).toBe('');
        });

        it('hands over anyway after the cap, so a picture that never loads cannot hold the dive', async () => {
            const { controller } = await push();

            controller.commitDive(vi.fn());

            const mark = vi.spyOn(performance, 'mark');
            const { live } = mountLoading(controller);

            await vi.advanceTimersByTimeAsync(READY_TIMEOUT_MS + 20);

            expect(previews()).toHaveLength(0);
            expect(live.style.opacity).toBe('');
            expect(mark).toHaveBeenCalledWith('dive:hand-over:timeout');
        });

        it('keeps the copy at the last frame when the dive ends first: only the pictures or the cap end the wait', async () => {
            const { controller } = await push();

            controller.commitDive(vi.fn());

            const { placeholder } = mountLoading(controller);

            finishAll();
            await vi.advanceTimersByTimeAsync(100);

            expect(ghosts()).toHaveLength(1);
            expect(previews()).toHaveLength(1);

            placeholder.remove();
            await vi.advanceTimersByTimeAsync(50);

            expect(previews()).toHaveLength(0);
            expect(ghosts()).toHaveLength(1);

            // The dive restaged on the live page is already at its end, so it finishes at once.
            finishAll();
            await vi.advanceTimersByTimeAsync(0);

            expect(ghosts()).toHaveLength(0);
        });

        it('puts the live page back when something ends the dive during the wait', async () => {
            const { controller } = await push();

            controller.commitDive(vi.fn());

            const { live } = mountLoading(controller);

            controller.endDive();

            expect(live.style.opacity).toBe('');
            expect(live.style.pointerEvents).toBe('');
            expect(live.hasAttribute('style')).toBe(false);
            expect(previews()).toHaveLength(0);
            expect(ghosts()).toHaveLength(0);
        });
    });

    it('leaves nothing behind when something else ends the dive mid-push', async () => {
        const { controller, oldPage } = await push();

        controller.endDive();

        expect(ghosts()).toHaveLength(0);
        expect(previews()).toHaveLength(0);
        expect(oldPage.style.opacity).toBe('');
    });

    it('ends the dive when a navigation it did not start comes mid-push', async () => {
        const { controller } = await push();

        controller.noteNavigation(false);

        expect(ghosts()).toHaveLength(0);
        expect(previews()).toHaveLength(0);
    });

    it('puts the preview away when a committed push never gets its page', async () => {
        const { controller } = await push();

        controller.commitDive(vi.fn());
        await vi.advanceTimersByTimeAsync(ARMED_GUARD_MS);

        expect(previews()).toHaveLength(0);
        expect(ghosts()).toHaveLength(0);
    });

    it('moves the live page itself when there is nothing to show: no preview, no copy, the page not hidden', async () => {
        host.canShow = false;

        const { controller, oldPage } = await setup();

        expect(controller.holdDive('in', { settings: DEFAULT_SETTINGS, preview: { kind: 'dashboard', scrollTop: 0 } })).toBe(true);
        expect(host.shown).toBe(0);
        expect(previews()).toHaveLength(0);
        expect(ghosts()).toHaveLength(0);
        expect(oldPage.style.opacity).toBe('');
        expect(animated).toContain(oldPage);
    });
});
