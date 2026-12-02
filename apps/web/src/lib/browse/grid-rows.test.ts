import type { Document } from '@reverie/shared';
import { describe, expect, it } from 'vitest';
import { buildGridRows } from './grid-rows';

function doc(id: string, taken_at: string | null = '2026-11-20T10:00:00.000Z'): Document {
    return { id, taken_at, created_at: '2026-11-23T10:00:00.000Z' } as Document;
}

function ids(documents: Document[]): string {
    return documents.map((d) => d.id).join(',');
}

describe('buildGridRows', () => {
    it('chunks the documents into rows of `columns`, whatever month they were taken in', () => {
        const rows = buildGridRows([doc('1', '2026-11-20T10:00:00.000Z'), doc('2', '2025-12-31T23:59:00.000Z'), doc('3', null), doc('4'), doc('5')], {
            columns: 2,
        });

        expect(rows.map((row) => ids(row.documents))).toEqual(['1,2', '3,4', '5']);
    });

    it('keeps the order it was given', () => {
        const rows = buildGridRows([doc('3'), doc('1'), doc('2')], { columns: 3 });

        expect(rows.map((row) => ids(row.documents))).toEqual(['3,1,2']);
    });

    it('keys a row by its first document, so a later page leaves earlier keys alone', () => {
        const first = [doc('1'), doc('2'), doc('3')];
        const before = buildGridRows(first, { columns: 2 });
        const after = buildGridRows([...first, doc('4'), doc('5')], { columns: 2 });

        expect(after.slice(0, before.length - 1).map((row) => row.key)).toEqual(before.slice(0, -1).map((row) => row.key));
        expect(new Set(after.map((row) => row.key)).size).toBe(after.length);
    });

    it('takes the rows (with their widths and height) from `pack` when it is given', () => {
        const rows = buildGridRows([doc('1'), doc('2'), doc('3')], {
            columns: 2,
            pack: (documents) => [
                { documents: documents.slice(0, 1), widths: [300], height: 200 },
                { documents: documents.slice(1), widths: [150, 150], height: 200 },
            ],
        });

        expect(rows.map((row) => [ids(row.documents), row.widths, row.height])).toEqual([
            ['1', [300], 200],
            ['2,3', [150, 150], 200],
        ]);
        expect(rows.map((row) => row.key)).toEqual(['cards:1', 'cards:2']);
    });

    it('returns nothing for no documents', () => {
        expect(buildGridRows([], { columns: 2 })).toEqual([]);
        expect(buildGridRows([], { columns: 2, pack: () => [] })).toEqual([]);
    });
});
