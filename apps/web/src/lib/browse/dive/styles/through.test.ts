import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type DiveSettings } from '../defaults.js';
import { through } from './through.js';
import { buildStyle } from './testScene.js';

const THROUGH: DiveSettings = { ...DEFAULT_SETTINGS, style: 'through', outMs: 110, inDelay: 60, inMs: 240, amount: 3, easing: 'out' };

describe('through, with the numbers the tuner reads for buildThrough', () => {
    const { calls, built } = buildStyle(through, THROUGH);
    const byId = (list: typeof calls, id: string) => list.find((call) => call.id === `dive:through:${id}`);

    it('gives the leaving page the out animation and the arriving page the in animation', () => {
        expect(calls.map((call) => `${call.id}@${call.element}`).sort()).toEqual(['dive:through:in@child', 'dive:through:out@parent']);
    });

    it('takes the old page out over outMs, 1 to 0 and 1 to 1 + amount, on the quick-start curve', () => {
        expect(byId(calls, 'out')?.keyframes).toEqual([
            { opacity: 1, transform: 'scale(1)' },
            { opacity: 0, transform: 'scale(1.03)' },
        ]);
        expect(byId(calls, 'out')?.options).toEqual({ duration: 110, easing: 'cubic-bezier(.4,0,1,1)', fill: 'both' });
    });

    it('brings the new page in over inMs after inDelay, from 1 - amount, with the chosen easing', () => {
        expect(byId(calls, 'in')?.keyframes).toEqual([
            { opacity: 0, transform: 'scale(0.97)' },
            { opacity: 1, transform: 'scale(1)' },
        ]);
        expect(byId(calls, 'in')?.options).toEqual({ duration: 240, delay: 60, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'both' });
    });

    it('going up flips the sizes and keeps the timings', () => {
        const up = buildStyle(through, THROUGH, 'up').calls;

        expect(byId(up, 'out')?.keyframes).toEqual([
            { opacity: 1, transform: 'scale(1)' },
            { opacity: 0, transform: 'scale(0.97)' },
        ]);
        expect(byId(up, 'in')?.keyframes).toEqual([
            { opacity: 0, transform: 'scale(1.03)' },
            { opacity: 1, transform: 'scale(1)' },
        ]);
        expect(byId(up, 'out')?.options).toMatchObject({ duration: 110 });
        expect(byId(up, 'in')?.options).toMatchObject({ duration: 240, delay: 60 });
    });

    it('leads with the in animation: it ends last, and its clock is the dive', () => {
        expect(built.lead).toBe(built.animations[1]);
    });

    it('keeps both pages from growing a scrollbar while they are scaled', () => {
        const { styles } = buildStyle(through, THROUGH);

        expect(styles.map((entry) => entry.values)).toEqual([{ overflow: 'clip' }, { overflow: 'clip' }]);
    });

    it('is not seeked by move (swap and through are shares of the time)', () => {
        expect(through.seekBy).toBeUndefined();
    });
});
