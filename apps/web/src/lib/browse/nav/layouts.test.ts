import { describe, expect, it } from 'vitest';
import type { CardsRow } from '../grid-rows';
import { gridNavLayout, tableNavLayout } from './layouts.js';

const doc = (id: string) => ({ id }) as CardsRow['documents'][number];

describe('gridNavLayout', () => {
    const rows: CardsRow[] = [
        { key: 'r0', documents: [doc('a'), doc('b'), doc('c')] },
        { key: 'r1', documents: [doc('d')] },
    ];
    const measurements = [
        { start: 100, size: 200 },
        { start: 316, size: 200 },
    ];

    it('lays cards out as equal cells with the gap between them, from the list top', () => {
        const layout = gridNavLayout({ rows, measurements, scrollMargin: 100, width: 332, columns: 3, gap: 16, isCards: true, tileSide: 0 });

        expect(layout.rows.map((row) => row.top)).toEqual([0, 216]);
        expect(layout.rows[0]!.items.map((item) => [item.left, item.width])).toEqual([
            [0, 100],
            [116, 100],
            [232, 100],
        ]);
        expect(layout.rows[1]!.items).toHaveLength(1);
        expect(layout.order).toEqual(['a', 'b', 'c', 'd']);
    });

    it("uses a row's own widths in the tile layouts", () => {
        const justified: CardsRow[] = [{ key: 'j', documents: [doc('a'), doc('b')], widths: [300, 150], height: 220 }];
        const layout = gridNavLayout({
            rows: justified,
            measurements: [{ start: 0, size: 220 }],
            scrollMargin: 0,
            width: 454,
            columns: 2,
            gap: 4,
            isCards: false,
            tileSide: 100,
        });

        expect(layout.rows[0]!.items.map((item) => [item.left, item.width])).toEqual([
            [0, 300],
            [304, 150],
        ]);
    });

    it('skips rows the virtualizer has not measured', () => {
        const layout = gridNavLayout({
            rows,
            measurements: [{ start: 0, size: 10 }],
            scrollMargin: 0,
            width: 100,
            columns: 3,
            gap: 0,
            isCards: true,
            tileSide: 0,
        });

        expect(layout.rows).toHaveLength(1);
    });
});

describe('tableNavLayout', () => {
    it('is one full-width item per entry', () => {
        const layout = tableNavLayout(
            [
                { key: 'group:x', ids: ['x', 'y'] },
                { key: 'z', ids: ['z'] },
            ],
            [
                { start: 40, size: 44 },
                { start: 84, size: 44 },
            ],
            40,
            900,
            ['x', 'y', 'z'],
        );

        expect(layout.rows.map((row) => [row.top, row.height, row.items[0]!.width])).toEqual([
            [0, 44, 900],
            [44, 44, 900],
        ]);
        expect(layout.rows[0]!.items[0]!.ids).toEqual(['x', 'y']);
        expect(layout.order).toEqual(['x', 'y', 'z']);
    });
});
