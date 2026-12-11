import { describe, expect, it } from 'vitest';
import { parsePinchSettings, PINCH_DEFAULTS, spacingOf } from './pinch-settings.js';

describe('the stored pinch settings', () => {
    it('are the defaults when missing or unreadable', () => {
        expect(parsePinchSettings('not json')).toEqual(PINCH_DEFAULTS);
        expect(parsePinchSettings('null')).toEqual(PINCH_DEFAULTS);
        expect(parsePinchSettings('{}')).toEqual(PINCH_DEFAULTS);
    });

    it('keep what is stored and fill in the rest', () => {
        expect(parsePinchSettings(JSON.stringify({ reach: 2, stops: 'every' }))).toEqual({ ...PINCH_DEFAULTS, reach: 2, stops: 'every' });
    });

    it('bring a number out of range to the nearest end, and anything else back to its default', () => {
        const parsed = parsePinchSettings(JSON.stringify({ reach: 9, settleMs: 10, dissolveMs: '300', idleMs: null, pull: -1, stops: 'some' }));
        expect(parsed).toEqual({ reach: 2.5, settleMs: 150, dissolveMs: 300, idleMs: 80, pull: 0, stops: 'fewer' });
    });

    it('space the stops 1.55 times apart for "fewer", every stop otherwise', () => {
        expect(spacingOf('fewer')).toBe(1.55);
        expect(spacingOf('every')).toBe(1);
    });
});
