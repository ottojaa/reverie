// @vitest-environment jsdom
import { hasOverlayOpen, isPageKeyTarget } from '@/lib/browse/nav/guards';
import { DIVE_SETTINGS_STORAGE_KEY } from '@/lib/browse/dive/rig/storage';
import { act, createElement, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DivePanel } from './DivePanel';

const route = vi.hoisted(() => ({ pathname: '/browse/folder-1', isMobile: false }));

vi.mock('@tanstack/react-router', () => ({ useLocation: () => ({ pathname: route.pathname }) }));
vi.mock('@/lib/hooks/useIsMobile', () => ({ useIsMobile: () => route.isMobile }));

// React's act wants this flag in a test environment.
Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);

let host: HTMLDivElement;
let root: Root;

async function render(node: ReactNode = createElement(DivePanel)) {
    await act(async () => root.render(node));
}

const trigger = () => host.querySelector<HTMLButtonElement>('button[aria-label="Folder dive settings"]');
const panel = () => host.querySelector<HTMLElement>('aside');

async function open() {
    await act(async () => trigger()?.click());
}

/** Presses `type` on `target` the way the browser does: bubbling, cancelable. */
function fire(target: Element, event: Event) {
    return act(async () => {
        target.dispatchEvent(event);
    });
}

beforeEach(() => {
    route.pathname = '/browse/folder-1';
    route.isMobile = false;
    localStorage.clear();
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    // jsdom has no matchMedia; motion asks it for reduced motion.
    vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query.includes('reduce'),
        media: query,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
    }));
});

afterEach(async () => {
    await act(async () => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
});

describe('where the panel is', () => {
    it.each(['/browse', '/browse/folder-1', '/browse/folder-1/'])('has its button on %s', async (pathname) => {
        route.pathname = pathname;
        await render();

        expect(trigger()).not.toBeNull();
    });

    it.each(['/search', '/favourites', '/documents/abc', '/settings', '/'])('has no button on %s', async (pathname) => {
        route.pathname = pathname;
        await render();

        expect(trigger()).toBeNull();
        expect(host.innerHTML).toBe('');
    });

    it('has no button on a touch screen', async () => {
        route.isMobile = true;
        await render();

        expect(host.innerHTML).toBe('');
    });
});

describe('opening and closing', () => {
    it('opens a panel named Folder dive with a test rig tag, over the button', async () => {
        await render();
        await open();

        expect(panel()?.getAttribute('aria-label')).toBe('Folder dive settings');
        expect(panel()?.textContent).toContain('Folder dive');
        expect(panel()?.textContent).toContain('test rig');
        expect(trigger()).toBeNull();
    });

    it('shows Preset 1 pressed, the controls, the settings line and both buttons', async () => {
        await render();
        await open();

        const pressed = Array.from(panel()!.querySelectorAll('[aria-pressed="true"]')).map((button) => button.textContent);

        expect(pressed).toEqual(['Preset 1']);
        expect(panel()!.textContent).toContain('Preset 3');
        expect(panel()!.querySelectorAll('input[type="range"]').length).toBeGreaterThan(5);
        expect(panel()!.textContent).toContain('Copy settings');
        expect(panel()!.textContent).toContain('Back to Preset 1');
        expect(panel()!.textContent).toContain('"style":"swap","duration":260');
    });

    it('closes with the close button', async () => {
        await render();
        await open();
        await act(async () => panel()!.querySelector<HTMLButtonElement>('button[aria-label="Close folder dive settings"]')!.click());

        expect(panel()).toBeNull();
        expect(trigger()).not.toBeNull();
    });

    it('closes on Escape from inside, and lets the Escape travel on (a push in progress is cancelled by it)', async () => {
        const seen = vi.fn();

        window.addEventListener('keydown', seen);
        await render();
        await open();

        const field = panel()!.querySelector('input[type="range"]')!;

        await fire(field, new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));

        expect(panel()).toBeNull();
        expect(seen).toHaveBeenCalledTimes(1);
        window.removeEventListener('keydown', seen);
    });

    it('stays open when Escape is pressed with focus outside it', async () => {
        await render();
        await open();
        await fire(document.body, new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));

        expect(panel()).not.toBeNull();
    });

    it('moves focus to its close button when it is opened', async () => {
        await render();
        await open();

        expect(document.activeElement).toBe(panel()!.querySelector('button[aria-label="Close folder dive settings"]'));
    });

    it('leaves focus where it is when it comes back open on a page that has just arrived', async () => {
        await render();
        await open();

        // A document page: no panel there. Then the folder page again, with the page's own element focused.
        route.pathname = '/document/doc-1';
        await render();
        route.pathname = '/browse/folder-1';

        const field = document.createElement('input');

        host.append(field);
        field.focus();
        await render();

        expect(panel()).not.toBeNull();
        expect(document.activeElement).toBe(field);
    });

    it('does not trap focus: Tab is left alone', async () => {
        await render();
        await open();

        const press = new KeyboardEvent('keydown', { key: 'Tab', bubbles: true, cancelable: true });

        await fire(panel()!.querySelector('input')!, press);

        expect(press.defaultPrevented).toBe(false);
    });
});

describe('taking no part in the page', () => {
    it('is no dialog, menu or listbox, so the page keeps its own shortcuts and gestures', async () => {
        await render();
        await open();

        expect(hasOverlayOpen(document)).toBe(false);
    });

    it("is not page content: a key aimed into it is not the page's, even from a slider or a select", async () => {
        const scrollArea = document.createElement('main');

        document.body.append(scrollArea);
        await render();
        await open();

        for (const target of [panel()!.querySelector('input[type="range"]')!, panel()!.querySelector('select')!, panel()!.querySelector('button')!]) {
            expect(isPageKeyTarget(target, scrollArea)).toBe(false);
        }

        scrollArea.remove();
    });

    it('keeps pointer presses and clicks inside it away from the page behind', async () => {
        const behind = vi.fn();

        await render(createElement('div', { onPointerDown: behind, onMouseDown: behind, onClick: behind }, createElement(DivePanel)));
        window.addEventListener('pointerdown', behind);
        window.addEventListener('mousedown', behind);
        await open();

        // The button's own press must not reach the page either.
        expect(behind).not.toHaveBeenCalled();

        const field = panel()!.querySelector('input[type="range"]')!;

        for (const type of ['pointerdown', 'mousedown', 'click']) await fire(field, new MouseEvent(type, { bubbles: true, cancelable: true }));

        expect(behind).not.toHaveBeenCalled();
        window.removeEventListener('pointerdown', behind);
        window.removeEventListener('mousedown', behind);
    });
});

describe('what it changes', () => {
    it('stores a change for the next dive, and marks no preset once the settings are neither', async () => {
        await render();
        await open();

        const duration = panel()!.querySelector<HTMLInputElement>('#dive-duration')!;

        await act(async () => {
            const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;

            set.call(duration, '300');
            duration.dispatchEvent(new Event('input', { bubbles: true }));
        });

        expect(JSON.parse(localStorage.getItem(DIVE_SETTINGS_STORAGE_KEY)!)).toMatchObject({ duration: 300 });
        expect(panel()!.querySelectorAll('[aria-pressed="true"]')).toHaveLength(0);
    });

    it('applies Preset 2 and goes back to Preset 1, keeping the speed', async () => {
        localStorage.setItem(DIVE_SETTINGS_STORAGE_KEY, JSON.stringify({ rate: 0.25 }));
        await render();
        await open();

        const named = (text: string) => Array.from(panel()!.querySelectorAll('button')).find((button) => button.textContent === text)!;

        await act(async () => named('Preset 2').click());

        expect(JSON.parse(localStorage.getItem(DIVE_SETTINGS_STORAGE_KEY)!)).toMatchObject({ duration: 320, returnPct: 65, rate: 0.25 });
        expect(named('Preset 2').getAttribute('aria-pressed')).toBe('true');

        await act(async () => named('Back to Preset 1').click());

        expect(JSON.parse(localStorage.getItem(DIVE_SETTINGS_STORAGE_KEY)!)).toMatchObject({ duration: 260, rate: 0.25 });
        expect(named('Preset 1').getAttribute('aria-pressed')).toBe('true');
    });

    it("applies Preset 3: exactly the tuner's settings, and the copy line reads as its JSON", async () => {
        await render();
        await open();

        const named = (text: string) => Array.from(panel()!.querySelectorAll('button')).find((button) => button.textContent === text)!;

        await act(async () => named('Preset 3').click());

        expect(JSON.parse(localStorage.getItem(DIVE_SETTINGS_STORAGE_KEY)!)).toMatchObject({
            style: 'open',
            opening: 'grow',
            pics: 'travel',
            duration: 430,
            returnPct: 55,
            easing: 'custom',
            x1: 0.34,
            y1: 0.11,
            x2: 0.1,
            y2: 1,
            inFrom: 30,
            inTo: 90,
            newScale: 71,
            oldOpacity: 0,
            oldBy: 80,
            oldScale: 105,
            tint: 'no',
            follow: 'yes',
            followTo: 40,
        });
        expect(named('Preset 3').getAttribute('aria-pressed')).toBe('true');
        expect(panel()!.textContent).toContain('"style":"open","opening":"grow","pics":"travel","duration":430');
    });

    it('shows broken stored settings as the Preset 1 that plays', async () => {
        localStorage.setItem(DIVE_SETTINGS_STORAGE_KEY, '{nonsense');
        await render();
        await open();

        expect(panel()!.querySelector('[aria-pressed="true"]')?.textContent).toBe('Preset 1');
    });
});
