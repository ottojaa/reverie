import { afterEach, describe, expect, it } from 'vitest';
import { anchoredScrollTop, holdAnchor, readAnchor, takeAnchor } from './zoom-anchor.js';

afterEach(() => holdAnchor(null));

describe('anchoredScrollTop', () => {
    it('keeps the point where it was on screen', () => {
        // A point 100 px below the top edge, in the middle of a 200 px row that now starts at 1000: row middle is 1100.
        expect(anchoredScrollTop({ id: 'a', fraction: 0.5, screenY: 100 }, 1000, 200)).toBe(1000);
    });

    it('lands a first-in-view anchor with its top edge where it was', () => {
        expect(anchoredScrollTop({ id: 'a', fraction: 0, screenY: -30 }, 640, 180)).toBe(670);
    });

    it('never goes above the top', () => {
        expect(anchoredScrollTop({ id: 'a', fraction: 0, screenY: 300 }, 100, 180)).toBe(0);
    });
});

describe('the held record', () => {
    it('is taken once', () => {
        holdAnchor({ id: 'a', fraction: 0, screenY: 0 });

        expect(takeAnchor()).toEqual({ id: 'a', fraction: 0, screenY: 0 });
        expect(takeAnchor()).toBeNull();
    });

    it('is replaced by the next one, and cleared by null', () => {
        holdAnchor({ id: 'a', fraction: 0, screenY: 0 });
        holdAnchor({ id: 'b', fraction: 1, screenY: 5 });

        expect(takeAnchor()?.id).toBe('b');

        holdAnchor({ id: 'c', fraction: 0, screenY: 0 });
        holdAnchor(null);

        expect(takeAnchor()).toBeNull();
    });
});

describe('readAnchor without a point', () => {
    const cell = (id: string, top: number, height: number) => ({
        getAttribute: () => id,
        getBoundingClientRect: () => ({ top, bottom: top + height, height }),
    });
    const scroller = (cells: ReturnType<typeof cell>[]) =>
        ({ getBoundingClientRect: () => ({ top: 100 }), querySelectorAll: () => cells }) as unknown as HTMLElement;

    it('takes the first document that starts on screen, not one cut by the top edge', () => {
        const anchor = readAnchor(scroller([cell('cut', -102, 225), cell('first', 123, 225)]));

        expect(anchor).toEqual({ id: 'first', fraction: 0, screenY: 23 });
    });

    it('falls back to the cut one when nothing starts on screen', () => {
        const anchor = readAnchor(scroller([cell('cut', -102, 225)]));

        expect(anchor?.id).toBe('cut');
    });

    it('skips what is entirely above', () => {
        const anchor = readAnchor(scroller([cell('gone', -300, 100), cell('first', 100, 100)]));

        expect(anchor?.id).toBe('first');
    });

    it('is null with nothing drawn', () => {
        expect(readAnchor(scroller([]))).toBeNull();
    });
});
