import { describe, expect, it } from 'vitest';
import { locateShown, neighbourIndex, positionOf } from './position.js';

const ids = ['a', 'b', 'c', 'd'];

describe('locateShown', () => {
    it('finds the id among the ids', () => {
        expect(locateShown(ids, 'c', null)).toEqual({ index: 2, present: true });
    });

    it('follows the id when the list reorders', () => {
        expect(locateShown(['d', 'a', 'c', 'b'], 'c', 2)).toEqual({ index: 2, present: true });
        expect(locateShown(['c', 'a', 'b', 'd'], 'c', 2)).toEqual({ index: 0, present: true });
    });

    it('keeps the slot once the id has left the list', () => {
        expect(locateShown(['a', 'b', 'd'], 'c', 2)).toEqual({ index: 2, present: false });
    });

    it('keeps a slot past the end inside the list', () => {
        expect(locateShown(['a', 'b'], 'd', 3)).toEqual({ index: 2, present: false });
    });

    it('is null for an id that was never in the list', () => {
        expect(locateShown(ids, 'x', null)).toBeNull();
    });
});

describe('neighbourIndex', () => {
    it('steps from a present id', () => {
        expect(neighbourIndex({ index: 2, present: true }, 1)).toBe(3);
        expect(neighbourIndex({ index: 2, present: true }, -1)).toBe(1);
    });

    it('opens what slid into the slot, and the item before it', () => {
        expect(neighbourIndex({ index: 2, present: false }, 1)).toBe(2);
        expect(neighbourIndex({ index: 2, present: false }, -1)).toBe(1);
    });
});

describe('positionOf', () => {
    it('counts from 1 and never passes the total', () => {
        expect(positionOf({ index: 4, present: true }, 61)).toBe(5);
        expect(positionOf({ index: 60, present: false }, 60)).toBe(60);
    });
});
