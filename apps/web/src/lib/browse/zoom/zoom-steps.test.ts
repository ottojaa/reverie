import { describe, expect, it } from 'vitest';
import { getColumnCount } from '../column-count.js';
import { cellWidthOf, columnsAt, gapOf, isZoomColumns, justifiedHeightOf, levelOf, lookOf, rowHeightOf, stepFrom, thumbnailFor } from './zoom-steps.js';

describe('the steps', () => {
    it('has the nine stops, most columns at level 0', () => {
        expect([0, 1, 2, 3, 4, 5, 6, 7, 8].map(columnsAt)).toEqual([16, 12, 10, 8, 6, 5, 4, 3, 2]);
    });

    it('clamps a level past either end', () => {
        expect(columnsAt(-3)).toBe(16);
        expect(columnsAt(42)).toBe(2);
    });

    it('goes level -> columns -> level', () => {
        for (let level = 0; level < 9; level++) expect(levelOf(columnsAt(level))).toBe(level);
    });

    it('steps in and out one stop and stays at the ends', () => {
        expect(stepFrom(5, 'out')).toBe(6);
        expect(stepFrom(6, 'out')).toBe(8);
        expect(stepFrom(16, 'out')).toBe(16);
        expect(stepFrom(12, 'in')).toBe(10);
        expect(stepFrom(2, 'in')).toBe(2);
    });

    it('treats a stored count that is no step as invalid', () => {
        expect(isZoomColumns(8)).toBe(true);
        expect(isZoomColumns(7)).toBe(false);
        expect(isZoomColumns(1)).toBe(false);
        expect(isZoomColumns('8')).toBe(false);
    });

    it('has every by-width default from two columns up as a step, so "by width" is always on the slider', () => {
        for (const width of [700, 800, 1050, 1136, 1616]) expect(isZoomColumns(getColumnCount(width))).toBe(true);
    });
});

describe('the looks', () => {
    it('is details to 6, name at 8 and 10, picture at 12 and 16', () => {
        expect([1, 2, 3, 4, 5, 6, 8, 10, 12, 16].map(lookOf)).toEqual([
            'details',
            'details',
            'details',
            'details',
            'details',
            'details',
            'name',
            'name',
            'picture',
            'picture',
        ]);
    });

    it('has a 16, 10 or 4 px gap by look', () => {
        expect([5, 8, 16].map(gapOf)).toEqual([16, 10, 4]);
    });

    it("keeps today's row height at the by-width default (5 columns, 1136 px)", () => {
        const cell = (1136 - 16 * 4) / 5;

        expect(rowHeightOf(1136, 5)).toBeCloseTo((cell - 2) * 0.75 + 64 + 2);
    });

    it('is the square side at the picture look and a short footer at the name look', () => {
        expect(rowHeightOf(1136, 16)).toBeCloseTo(cellWidthOf(1136, 16));
        expect(rowHeightOf(1136, 8)).toBeCloseTo((cellWidthOf(1136, 8) - 2) * 0.75 + 28 + 2);
    });
});

describe('justified height', () => {
    it("is the drawing's rule: about 216 px at 5 columns in a 1136 px grid, 256 at 6 in 1616", () => {
        expect(Math.round(justifiedHeightOf(1136, 5))).toBe(216);
        expect(Math.round(justifiedHeightOf(1616, 6))).toBe(257);
    });

    it('grows as the columns shrink', () => {
        expect(justifiedHeightOf(1136, 2)).toBeGreaterThan(justifiedHeightOf(1136, 8));
    });
});

describe('thumbnailFor', () => {
    it('asks for the smallest size that covers the cell at this pixel ratio', () => {
        expect(thumbnailFor(70, 1)).toBe('sm');
        expect(thumbnailFor(190, 1)).toBe('sm');
        expect(thumbnailFor(190, 2)).toBe('sm');
        expect(thumbnailFor(200, 2)).toBe('md');
        expect(thumbnailFor(500, 2)).toBe('lg');
    });

    it('never asks for more than the largest size', () => {
        expect(thumbnailFor(2000, 2)).toBe('lg');
    });

    it('asks for the 384 px size at 8 columns and above in a 1440 window at ratio 2', () => {
        for (const columns of [8, 10, 12, 16]) expect(thumbnailFor(cellWidthOf(1136, columns), 2)).toBe('sm');
    });
});
