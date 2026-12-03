import { describe, expect, it } from 'vitest';
import { flatIndexOf, hitItems, keyAfterRemoval, moveFocus, shiftLayout, startKey, type NavLayout } from './geometry.js';

/** Justified-like: rows of different heights and widths. */
const layout: NavLayout = {
    order: ['a', 'b', 'c', 'd', 'e', 'e2', 'f'],
    rows: [
        {
            top: 0,
            height: 100,
            items: [
                { key: 'a', ids: ['a'], left: 0, width: 300 },
                { key: 'b', ids: ['b'], left: 300, width: 100 },
                { key: 'c', ids: ['c'], left: 400, width: 200 },
            ],
        },
        {
            top: 110,
            height: 100,
            items: [
                { key: 'd', ids: ['d'], left: 0, width: 150 },
                { key: 'e', ids: ['e', 'e2'], left: 150, width: 450 },
            ],
        },
        { top: 220, height: 100, items: [{ key: 'f', ids: ['f'], left: 0, width: 200 }] },
    ],
};

describe('moveFocus', () => {
    it('moves along a row and stops at its ends', () => {
        expect(moveFocus(layout, 'a', 'right', 3)?.key).toBe('b');
        expect(moveFocus(layout, 'c', 'right', 3)).toBeNull();
        expect(moveFocus(layout, 'a', 'left', 3)).toBeNull();
    });

    it('goes up and down to the item under the same x', () => {
        expect(moveFocus(layout, 'c', 'down', 3)?.key).toBe('e');
        expect(moveFocus(layout, 'b', 'down', 3)?.key).toBe('e');
        expect(moveFocus(layout, 'a', 'down', 3, 100)?.key).toBe('d');
        expect(moveFocus(layout, 'e', 'up', 3, 500)?.key).toBe('c');
    });

    it('remembers the starting column through a short row', () => {
        const down = moveFocus(layout, 'c', 'down', 3)!;
        const shortRow = moveFocus(layout, down.key, 'down', 3, down.x)!;
        const back = moveFocus(layout, shortRow.key, 'up', 3, shortRow.x)!;

        expect([down.key, shortRow.key, back.key]).toEqual(['e', 'f', 'e']);
        expect(back.x).toBe(500);
    });

    it('reports the end when down has nowhere to go', () => {
        expect(moveFocus(layout, 'f', 'down', 3)).toMatchObject({ key: 'f', hitEnd: true });
        expect(moveFocus(layout, 'a', 'up', 3)).toMatchObject({ key: 'a', hitEnd: false });
    });

    it('does Home, End and the page keys', () => {
        expect(moveFocus(layout, 'e', 'home', 3)?.key).toBe('a');
        expect(moveFocus(layout, 'a', 'end', 3)?.key).toBe('f');
        expect(moveFocus(layout, 'a', 'pageDown', 2)?.key).toBe('f');
        expect(moveFocus(layout, 'f', 'pageUp', 1)?.key).toBe('d');
    });

    it('treats a table as one item per row', () => {
        const table: NavLayout = {
            order: ['r0', 'r1', 'r2'],
            rows: [0, 1, 2].map((i) => ({ top: i * 40, height: 40, items: [{ key: `r${i}`, ids: [`r${i}`], left: 0, width: 800 }] })),
        };

        expect(moveFocus(table, 'r0', 'down', 3)?.key).toBe('r1');
        expect(moveFocus(table, 'r1', 'right', 3)).toBeNull();
        expect(moveFocus(table, 'r2', 'down', 3)?.hitEnd).toBe(true);
    });

    it('returns null for a key that is not in the layout', () => {
        expect(moveFocus(layout, 'zzz', 'down', 3)).toBeNull();
    });
});

describe('hitItems', () => {
    it('returns the ids of every item the rectangle touches, groups included, in reading order', () => {
        expect(hitItems(layout, { left: 350, top: 90, right: 420, bottom: 130 })).toEqual(['b', 'c', 'e', 'e2']);
    });

    it('returns nothing for a rectangle in a gap', () => {
        expect(hitItems(layout, { left: 0, top: 101, right: 600, bottom: 109 })).toEqual([]);
    });
});

describe('startKey', () => {
    it('prefers the anchor, then the first selected item, then the first item in view', () => {
        expect(startKey(layout, 'e2', new Set(), null, 0)).toEqual({ key: 'e', fromContext: true });
        expect(startKey(layout, null, new Set(['c', 'd']), null, 0)).toEqual({ key: 'c', fromContext: true });
        expect(startKey(layout, null, new Set(), 'f', 0)).toEqual({ key: 'f', fromContext: true });
        expect(startKey(layout, null, new Set(), 'gone', 150)).toEqual({ key: 'd', fromContext: false });
        expect(startKey(layout, null, new Set(), null, 0)).toEqual({ key: 'a', fromContext: false });
    });

    it('is null for an empty list', () => {
        expect(startKey({ rows: [], order: [] }, null, new Set(), null, 0)).toBeNull();
    });

    it('moves a layout measured from its own element into page coordinates', () => {
        const moved = shiftLayout(layout, 24, 300);

        expect(moved.rows[1]!.top).toBe(410);
        expect(moved.rows[1]!.items[1]!.left).toBe(174);
        expect(layout.rows[1]!.top).toBe(110);
    });
});

describe('after a removal', () => {
    it('lands on the item now at the old position, clamped', () => {
        const shorter: NavLayout = {
            order: ['a', 'c'],
            rows: [
                {
                    top: 0,
                    height: 100,
                    items: [
                        { key: 'a', ids: ['a'], left: 0, width: 10 },
                        { key: 'c', ids: ['c'], left: 10, width: 10 },
                    ],
                },
            ],
        };

        expect(keyAfterRemoval(shorter, 1)).toBe('c');
        expect(keyAfterRemoval(shorter, 5)).toBe('c');
        expect(keyAfterRemoval({ rows: [], order: [] }, 0)).toBeNull();
        expect(flatIndexOf(layout, 'd')).toBe(3);
    });
});
