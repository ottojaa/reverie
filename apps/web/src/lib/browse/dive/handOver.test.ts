// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { READY_TIMEOUT_MS, waitForPage } from './handOver.js';

vi.mock('./freeze.js', () => ({ toVisibleArea: () => ({ left: 0, top: 0, width: 100, height: 100 }) }));

/** A page with one loading placeholder inside the visible area, which never clears. */
function pageWithPlaceholder(): HTMLElement {
    const page = document.createElement('div');
    const pulse = document.createElement('div');

    pulse.className = 'animate-pulse';
    pulse.getBoundingClientRect = () => ({ left: 10, top: 10, right: 50, bottom: 50, width: 40, height: 40, x: 10, y: 10, toJSON: () => ({}) });
    page.append(pulse);

    return page;
}

describe('waitForPage', () => {
    let frames = 0;

    beforeEach(() => {
        vi.useFakeTimers();
        frames = 0;
        vi.stubGlobal('requestAnimationFrame', (callback: (time: number) => void) => {
            frames++;

            return setTimeout(() => callback(0), 16) as unknown as number;
        });
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    it('is ready at once when nothing in view is loading', async () => {
        const wait = waitForPage(document.createElement('div'), document.createElement('div'));

        await expect(wait.done).resolves.toBe('ready');
    });

    it('gives up at the limit, and then stops looking at the page every frame', async () => {
        const wait = waitForPage(pageWithPlaceholder(), document.createElement('div'));
        const result = wait.done;

        await vi.advanceTimersByTimeAsync(READY_TIMEOUT_MS);
        await expect(result).resolves.toBe('timeout');

        // One more frame may already be in flight; after it nothing asks for another.
        await vi.advanceTimersByTimeAsync(100);
        const settledAt = frames;

        await vi.advanceTimersByTimeAsync(1000);
        expect(frames).toBe(settledAt);
    });

    it('stops looking when it is cancelled', async () => {
        const wait = waitForPage(pageWithPlaceholder(), document.createElement('div'));

        await vi.advanceTimersByTimeAsync(50);
        wait.cancel();
        await vi.advanceTimersByTimeAsync(100);
        const settledAt = frames;

        await vi.advanceTimersByTimeAsync(1000);
        expect(frames).toBe(settledAt);
    });
});
