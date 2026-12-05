import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../defaults.js';
import { STYLES } from '../styles/index.js';
import { swap } from '../styles/swap.js';
import { parseSettings, sanitiseSettings } from './sanitise.js';

describe('sanitiseSettings', () => {
    it('gives back whole settings unchanged when they are fine', () => {
        const fine = { ...DEFAULT_SETTINGS, style: 'zoom', duration: 400, easing: 'spring', rate: 0.25, origin: 'folder', follow: 'no' };

        expect(sanitiseSettings(fine)).toEqual(fine);
    });

    it("takes Preset 1's value for a key that is missing", () => {
        expect(sanitiseSettings({ duration: 500 })).toEqual({ ...DEFAULT_SETTINGS, duration: 500 });
        expect(sanitiseSettings({})).toEqual(DEFAULT_SETTINGS);
    });

    it("clamps a number to its control's range", () => {
        const result = sanitiseSettings({ duration: 99999, returnPct: -5, newScale: 1000, oldScale: 10, y1: -9, rate: 1 });

        expect(result.duration).toBe(1500);
        expect(result.returnPct).toBe(20);
        expect(result.newScale).toBe(100);
        expect(result.oldScale).toBe(100);
        expect(result.y1).toBe(-1);
    });

    it("takes Preset 1's value for a string, null, NaN or Infinity where a number belongs", () => {
        const result = sanitiseSettings({ duration: '500', inFrom: null, inTo: Number.NaN, oldBy: Number.POSITIVE_INFINITY, followTo: {} });

        expect(result).toEqual(DEFAULT_SETTINGS);
    });

    it("takes Preset 1's value for an option the control does not list", () => {
        const result = sanitiseSettings({ easing: 'bouncy', origin: 'corner', follow: 'maybe', rate: 7 });

        expect(result.easing).toBe(DEFAULT_SETTINGS.easing);
        expect(result.origin).toBe(DEFAULT_SETTINGS.origin);
        expect(result.follow).toBe(DEFAULT_SETTINGS.follow);
        expect(result.rate).toBe(DEFAULT_SETTINGS.rate);
    });

    it('does not take a number as a style, nor the string "1" as the rate 1', () => {
        expect(sanitiseSettings({ style: 7 })).toEqual(DEFAULT_SETTINGS);
        expect(sanitiseSettings({ rate: '0.5' }).rate).toBe(1);
    });

    it('takes the whole of Preset 1 for a style nobody has heard of, whatever else is stored', () => {
        expect(sanitiseSettings({ style: 'spin', duration: 900, easing: 'linear' })).toEqual(DEFAULT_SETTINGS);
    });

    it('accepts a stored style exactly when the registry has it', () => {
        for (const name of Object.keys(STYLES))
            expect(sanitiseSettings({ style: name, duration: 900 })).toEqual({ ...DEFAULT_SETTINGS, style: name, duration: 900 });

        // A name the registry gets later is valid at once (the rest of what is stored is kept); nothing else lists the style names.
        STYLES['probe'] = swap;

        try {
            expect(sanitiseSettings({ style: 'probe', duration: 900 }).duration).toBe(900);
        } finally {
            delete STYLES['probe'];
        }

        expect(sanitiseSettings({ style: 'probe', duration: 900 })).toEqual(DEFAULT_SETTINGS);
        expect(sanitiseSettings({ style: 'toString', duration: 900 })).toEqual(DEFAULT_SETTINGS);
    });

    it('keeps grow and open, which are built', () => {
        expect(sanitiseSettings({ style: 'grow', duration: 900 })).toEqual({ ...DEFAULT_SETTINGS, style: 'grow', duration: 900 });
        expect(sanitiseSettings({ style: 'open' }).style).toBe('open');
    });

    it("takes Preset 1's value for an opening or pictures option nobody lists, and for a tint that is a number", () => {
        const result = sanitiseSettings({ style: 'open', opening: 'spin', pics: 7, tint: 1 });

        expect(result).toEqual({ ...DEFAULT_SETTINGS, style: 'open' });
    });

    it('clamps how soon the tile pictures are gone to 0 to 100, and takes the default for a string', () => {
        expect(sanitiseSettings({ ghostOut: 400 }).ghostOut).toBe(100);
        expect(sanitiseSettings({ ghostOut: -20 }).ghostOut).toBe(0);
        expect(sanitiseSettings({ ghostOut: '50%' }).ghostOut).toBe(DEFAULT_SETTINGS.ghostOut);
    });

    it('ignores keys no control has', () => {
        const result = sanitiseSettings({ duration: 300, head: 'moves', layout: 'cards', extra: true });

        expect(result).toEqual({ ...DEFAULT_SETTINGS, duration: 300 });
        expect(Object.keys(result)).toEqual(Object.keys(DEFAULT_SETTINGS));
    });

    it('takes the whole of Preset 1 for something that is not an object', () => {
        for (const value of [null, undefined, 3, 'swap', true, [], [1, 2]]) expect(sanitiseSettings(value)).toEqual(DEFAULT_SETTINGS);
    });
});

describe('parseSettings', () => {
    it('reads stored JSON and makes it safe', () => {
        expect(parseSettings(JSON.stringify({ style: 'through', outMs: 5, amount: 2.5 }))).toEqual({
            ...DEFAULT_SETTINGS,
            style: 'through',
            outMs: 20,
            amount: 2.5,
        });
    });

    it('takes the whole of Preset 1 for broken JSON or an empty string', () => {
        for (const text of ['{', '', 'undefined', '{"style":', 'null']) expect(parseSettings(text)).toEqual(DEFAULT_SETTINGS);
    });
});
