import { describe, expect, it } from 'vitest';
import { DIVE_MS, followTime, swapKeyframes, swapOptions, toRoles } from './swap.js';

describe('swapKeyframes', () => {
    it('fades the parent out by 60% of the time without changing its size', () => {
        const { opacity, transform } = swapKeyframes('parent');

        expect(opacity).toEqual([{ opacity: 1 }, { opacity: 0, offset: 0.6 }, { opacity: 0 }]);
        expect(transform.map((frame) => frame.transform)).toEqual(['scale(1)', 'scale(1)', 'scale(1)']);
    });

    it('fades the child in from 25% of the time to the end while it grows from 93% to 100%, landing softly', () => {
        const { opacity, transform } = swapKeyframes('child');

        expect(opacity.map((frame) => [frame.opacity, frame.offset])).toEqual([
            [0, undefined],
            [0, 0.25],
            [1, 1],
        ]);
        expect(transform).toEqual([
            { transform: 'scale(0.93)' },
            { transform: 'scale(0.93)', offset: 0.25, easing: 'cubic-bezier(.16,1,.3,1)' },
            { transform: 'scale(1)' },
        ]);
    });

    it('animates nothing but opacity and transform', () => {
        for (const role of ['parent', 'child'] as const) {
            const { opacity, transform } = swapKeyframes(role);
            const properties = new Set([...opacity, ...transform].flatMap((frame) => Object.keys(frame)));

            expect([...properties].filter((key) => !['offset', 'easing'].includes(key)).sort()).toEqual(['opacity', 'transform']);
        }
    });
});

describe('swapOptions', () => {
    it('lasts 260 ms, linear, in both directions, and plays up backwards', () => {
        expect(swapOptions('in')).toMatchObject({ duration: DIVE_MS, easing: 'linear', direction: 'normal', fill: 'both' });
        expect(swapOptions('up')).toMatchObject({ duration: 260, easing: 'linear', direction: 'reverse' });
    });
});

describe('toRoles', () => {
    it('has the parent leave going in and arrive going up', () => {
        expect(toRoles('in')).toEqual({ leaving: 'parent', arriving: 'child' });
        expect(toRoles('up')).toEqual({ leaving: 'child', arriving: 'parent' });
    });
});

describe('followTime', () => {
    it('moves a push through the first 35% of the time', () => {
        expect(followTime(0)).toBe(0);
        expect(followTime(1)).toBeCloseTo(91);
        expect(followTime(0.5)).toBeCloseTo(45.5);
    });

    it('stays inside 0 to 1', () => {
        expect(followTime(-1)).toBe(0);
        expect(followTime(4)).toBeCloseTo(91);
    });
});
