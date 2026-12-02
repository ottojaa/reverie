import type { DocumentSummaryResponse } from '@reverie/shared';
import { describe, expect, it } from 'vitest';
import { librarySubtitle, storageSegments, storageUsedText } from './library-storage';

function summary(image: number, video: number, file: number): DocumentSummaryResponse {
    const totals = (bytes: number) => ({ count: bytes === 0 ? 0 : 1, bytes });

    return { image: totals(image), video: totals(video), file: { ...totals(file), top_types: [] } };
}

describe('storageSegments', () => {
    it('lists the kinds largest first with their shares of the whole', () => {
        const segments = storageSegments(summary(100, 700, 200));

        expect(segments.map((s) => s.kind)).toEqual(['video', 'file', 'image']);
        expect(segments.map((s) => s.percent)).toEqual([70, 20, 10]);
    });

    it('keeps Photos, Videos, Files order for equal sizes', () => {
        expect(storageSegments(summary(5, 5, 5)).map((s) => s.kind)).toEqual(['image', 'video', 'file']);
    });

    it('gives an empty library zero shares rather than dividing by zero', () => {
        expect(storageSegments(summary(0, 0, 0)).map((s) => s.percent)).toEqual([0, 0, 0]);
    });
});

describe('storageUsedText', () => {
    it('says used of quota', () => {
        expect(storageUsedText(24_100_000_000, 1_100_000_000_000)).toBe('24.10 GB of 1.10 TB');
    });

    it('says only what is used when there is no quota', () => {
        expect(storageUsedText(5_000_000, 0)).toBe('5.0 MB used');
    });
});

describe('librarySubtitle', () => {
    it('counts the files and sums their size', () => {
        expect(librarySubtitle(summary(1_000_000, 0, 500_000))).toBe('2 files · 1.5 MB');
    });

    it('says "1 file" for one', () => {
        expect(librarySubtitle(summary(0, 0, 2_000))).toBe('1 file · 2.0 KB');
    });
});
