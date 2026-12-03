import { describe, expect, it } from 'vitest';
import { getColumnCount } from './column-count.js';

describe('getColumnCount', () => {
    it('counts five cards in a 1440px window and six in a 1920px one', () => {
        expect(getColumnCount(1136)).toBe(5);
        expect(getColumnCount(1616)).toBe(6);
    });

    it('steps down through the breakpoints', () => {
        expect([1099, 1023, 767, 639].map((width) => getColumnCount(width))).toEqual([4, 3, 2, 1]);
    });

    it('holds the previous count until the width is clearly below its breakpoint', () => {
        expect(getColumnCount(1090, 5)).toBe(5);
        expect(getColumnCount(1070, 5)).toBe(4);
        expect(getColumnCount(1200, 4)).toBe(5);
    });
});
