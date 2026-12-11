import { describe, expect, it } from 'vitest';
import { ZOOM_COLUMNS } from '../zoom-steps.js';
import { toLevels, toStopLayout, toStopLayouts } from './pinch-geometry.js';
import { addRaw, nearestStop, pinchStops, rowSpacing, shouldSwap, STRETCH, toLayerFrame, toPinchPx, toRaw, toTextOpacities, toZoom } from './pinch-math.js';

// The files' width at a 1440 px window, as on the try-it page.
const GRID_WIDTH = 1136;
const layouts = toStopLayouts(GRID_WIDTH, 1);
const at = (columns: number) => ZOOM_COLUMNS.indexOf(columns);
const toColumns = (stops: number[]) => stops.map((k) => ZOOM_COLUMNS[k]);

describe('pinch stops', () => {
    it('are fewer and further apart: at least 1.55 times the last, both ends always', () => {
        expect(toColumns(pinchStops(toLevels(layouts, at(5)), at(5), 1.55))).toEqual([16, 8, 5, 3, 2]);
        expect(toColumns(pinchStops(toLevels(layouts, at(16)), at(16), 1.55))).toEqual([16, 10, 6, 3, 2]);
    });

    it('are all nine with "every size"', () => {
        expect(toColumns(pinchStops(toLevels(layouts, at(5)), at(5), 1))).toEqual([...ZOOM_COLUMNS]);
    });
});

describe('the wheel', () => {
    const wheel = (deltaY: number, keys: { ctrlKey?: boolean; metaKey?: boolean }, deltaMode = 0) => ({
        deltaY,
        deltaMode,
        ctrlKey: false,
        metaKey: false,
        ...keys,
    });

    it('takes a pinch (Ctrl) as it comes, in px', () => {
        expect(toPinchPx(wheel(-5, { ctrlKey: true }))).toBe(-5);
        expect(toPinchPx(wheel(-1, { ctrlKey: true }, 1))).toBe(-16);
    });

    it('takes Cmd + scroll at a third of a pinch, a scroll wheel sending larger deltas', () => {
        expect(toPinchPx(wheel(100, { metaKey: true }))).toBeCloseTo(32);
    });

    it('leaves any other wheel event alone', () => {
        expect(toPinchPx(wheel(100, {}))).toBeNull();
    });
});

describe('from the fingers to the zoom', () => {
    const stopLevels = [-1, 0, 0.6, 1.2];

    it('rests exactly on every stop, whatever the pull', () => {
        for (const pull of [0, 0.5, 0.9]) for (const level of stopLevels) expect(toZoom(level, stopLevels, pull)).toBeCloseTo(level, 10);
    });

    it('moves evenly with no pull, and slower near a stop with pull', () => {
        expect(toZoom(0.3, stopLevels, 0)).toBeCloseTo(0.3);
        expect(toZoom(0.03, stopLevels, 0.5)).toBeLessThan(0.03);
        expect(toZoom(0.3, stopLevels, 0.5)).toBeCloseTo(0.3);
    });

    it('holds at the densest stop and stretches a little past the largest', () => {
        expect(toZoom(-5, stopLevels, 0.5)).toBe(-1);
        const past = [1.25, 1.4, 2].map((raw) => toZoom(raw, stopLevels, 0.5));
        expect(past[0]).toBeGreaterThan(1.2);
        expect(past[1]).toBeGreaterThan(past[0] as number);
        expect(past[2]).toBeLessThan(1.2 + STRETCH);
    });

    it('goes back from a zoom to the fingers', () => {
        for (const z of [-0.7, 0.1, 0.45, 1.1, 1.25]) expect(toZoom(toRaw(z, stopLevels, 0.5), stopLevels, 0.5)).toBeCloseTo(z, 6);
    });

    it('keeps the fingers between the densest stop and the end of the rubber band', () => {
        expect(addRaw(0, -10, stopLevels)).toBe(-1);
        expect(addRaw(1.2, 10, stopLevels)).toBeCloseTo(1.2 + 3 * STRETCH);
        expect(addRaw(0, 0.25, stopLevels)).toBe(0.25);
    });

    it('settles on the nearest pinch stop', () => {
        const levels = [-1, -0.5, 0, 0.3, 0.6];
        const stops = [0, 2, 4];
        expect(nearestStop(0.2, stops, levels)).toBe(2);
        expect(nearestStop(0.4, stops, levels)).toBe(4);
        expect(nearestStop(-0.9, stops, levels)).toBe(0);
    });
});

describe('the dissolve', () => {
    it('swaps past half way, and a little further once it has gone (12% of the step)', () => {
        expect(shouldSwap(0.49, 0, 1)).toBe(false);
        expect(shouldSwap(0.55, 0, 1)).toBe(false);
        expect(shouldSwap(0.56, 0, 1)).toBe(true);
        expect(shouldSwap(0.44, 1, 0)).toBe(true);
        expect(shouldSwap(0.5, 1, 1)).toBe(false);
    });

    it("shows one layout's names at a time: the one under for the first half, the top one for the second", () => {
        expect(toTextOpacities(2, 0.25)).toEqual([0, 0.5]);
        expect(toTextOpacities(2, 0.75)).toEqual([0.5, 0]);
        expect(toTextOpacities(2, 1)).toEqual([1, 1]);
        expect(toTextOpacities(1, 1)).toEqual([1]);
    });
});

describe('a drawn layout on a frame', () => {
    const shape = toStopLayout(GRID_WIDTH, 5, 1);

    it('is exactly the real one at rest', () => {
        const frame = toLayerFrame(shape, 1, shape.rowPitch, 3);
        expect(frame.k).toBeCloseTo(0);
        expect(frame.ky).toBeCloseTo(1);
        expect(frame.inv).toBe(1);
        expect(frame.nameOpacity).toBe(1);
        expect(frame.metaOpacity).toBe(1);
    });

    it('keeps its names at reading size and fades them as their room runs out', () => {
        const s = 0.5;
        const frame = toLayerFrame(shape, s, (shape.rowPitch - (shape.height - shape.picture)) * s, 0);
        expect(frame.inv).toBe(2);
        expect(frame.nameOpacity).toBe(0);
    });

    it("shares the row spacing between two stops, each stop's own at its rest", () => {
        const levels = [0, 1];
        const spacingOf = (k: number, z: number) => (k === 0 ? 100 : 300) * Math.exp(z - (levels[k] ?? 0));
        expect(rowSpacing(0, [0, 1], levels, spacingOf)).toBeCloseTo(100);
        expect(rowSpacing(1, [0, 1], levels, spacingOf)).toBeCloseTo(300);
        const half = rowSpacing(0.5, [0, 1], levels, spacingOf);
        expect(half).toBeCloseTo((spacingOf(0, 0.5) + spacingOf(1, 0.5)) / 2);
    });
});
