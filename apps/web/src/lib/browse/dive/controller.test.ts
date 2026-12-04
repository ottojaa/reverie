// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SCROLLER_ID } from './freeze.js';

/** What the controller reads of an `Animation`, with the calls it makes to put one away. */
interface FakeAnimation {
    currentTime: number;
    playbackRate: number;
    finished: Promise<void>;
    pause: () => void;
    play: () => void;
    cancel: () => void;
}

type Controller = typeof import('./controller.js');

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

    return { currentTime: 0, playbackRate: 1, finished, pause: vi.fn(), play: vi.fn(), cancel: vi.fn() };
}

function addPage(label: string): HTMLElement {
    const page = document.createElement('div');

    page.textContent = label;
    scroller.append(page);

    return page;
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
    const oldPage = addPage('old');

    controller.registerPage(oldPage);

    return { controller, oldPage };
}

beforeEach(() => {
    vi.useFakeTimers();
    animations = [];
    animated = [];
    finishAll = () => undefined;
    scroller = document.createElement('div');
    scroller.id = SCROLLER_ID;
    document.body.append(scroller);

    vi.stubGlobal('matchMedia', () => ({ matches: false }));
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
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

describe('the dive controller puts everything away', () => {
    it('leaves no copy of the old page when the dive has played to its end', async () => {
        const { controller } = await setup();
        const go = vi.fn();

        expect(controller.startDive('in', go)).toBe(true);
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

        controller.startDive('in', vi.fn());
        controller.registerPage(addPage('new'));
        controller.endDive();

        expect(ghosts()).toHaveLength(0);
        expect(animations.every((animation) => vi.mocked(animation.cancel).mock.calls.length > 0)).toBe(true);
    });

    it('puts the copy away by itself when the navigation is refused and the new page never comes', async () => {
        const { controller } = await setup();

        controller.startDive('in', vi.fn());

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
        controller.startDive('in', router);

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
        expect(controller.holdDive('in')).toBe(true);
        controller.seekDive(0.5);
        controller.commitDive(vi.fn());

        const next = addPageWithHeader('new');

        controller.registerPage(next.content);

        const copy = document.querySelector('[data-dive-ghost]');

        expect(copy?.querySelector('[data-page-header]')).toBeNull();
        expect(copy?.textContent).toBe('old');
        expect(animated.length).toBeGreaterThan(0);

        for (const target of animated) {
            expect([content, next.content].includes(target as HTMLElement) || copy?.contains(target)).toBe(true);
            expect(header.contains(target) || next.header.contains(target)).toBe(false);
        }
    });
});
