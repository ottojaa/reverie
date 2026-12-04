import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createCatchUp } from './catchUp.js';

/** What `requestAnimationFrame` is given. */
type FrameCallback = (time: number) => void;

let frames: FrameCallback[] = [];

function runFrame(): void {
    const due = frames;

    frames = [];
    for (const callback of due) callback(0);
}

beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameCallback) => frames.push(callback));
    vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
});

afterEach(() => vi.unstubAllGlobals());

describe('createCatchUp', () => {
    it('closes the gap to the fingers over several frames, never in one', () => {
        const shown: number[] = [];
        const catchUp = createCatchUp((p) => shown.push(p), vi.fn());

        catchUp.to(0.7);
        for (let i = 0; i < 4; i++) runFrame();

        expect(shown.length).toBe(4);
        expect(shown[0]).toBeLessThan(0.35);
        expect(shown.every((p, i) => i === 0 || p > shown[i - 1]!)).toBe(true);
        expect(shown.at(-1)).toBeLessThan(0.7);
    });

    it('lands on the fingers and says so when it is close enough', () => {
        const shown: number[] = [];
        const onDone = vi.fn();
        const catchUp = createCatchUp((p) => shown.push(p), onDone);

        catchUp.to(0.5);
        for (let i = 0; i < 40 && !onDone.mock.calls.length; i++) runFrame();

        expect(shown.at(-1)).toBe(0.5);
        expect(onDone).toHaveBeenCalledTimes(1);
        expect(frames).toHaveLength(0);
    });

    it('follows fingers that keep moving, and stops when cancelled', () => {
        const shown: number[] = [];
        const catchUp = createCatchUp((p) => shown.push(p), vi.fn());

        catchUp.to(0.4);
        runFrame();
        catchUp.to(0.9);
        runFrame();
        expect(shown[1]!).toBeGreaterThan(shown[0]!);

        catchUp.cancel();
        runFrame();

        expect(shown).toHaveLength(2);
    });
});
