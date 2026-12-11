import { describe, expect, it } from 'vitest';
import { parseStoredZoom } from './useZoom.js';

describe('the stored zoom', () => {
    it('opens a stored 1 column, from before the nine stops, at 2', () => {
        expect(parseStoredZoom('1')).toBe(2);
    });

    it('keeps a stop it has, and drops anything else', () => {
        expect(parseStoredZoom('5')).toBe(5);
        expect(parseStoredZoom('7')).toBeNull();
        expect(parseStoredZoom('"5"')).toBeNull();
        expect(parseStoredZoom('oops')).toBeNull();
    });
});
