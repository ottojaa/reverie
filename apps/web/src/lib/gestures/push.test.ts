import { describe, expect, it } from 'vitest';
import { createPush, PUSH_IDLE_MS, PUSH_REPEAT_LOCK_MS, type Push, type PushWheel } from './push.js';

function wheel(deltaY: number, overrides: Partial<PushWheel> = {}): PushWheel {
    return { deltaY, deltaMode: 0, ctrlKey: false, metaKey: false, clientX: 40, clientY: 60, ...overrides };
}

function setup() {
    const commits: Push[] = [];
    const tracker = createPush((push) => commits.push(push));

    return { commits, tracker };
}

describe('createPush', () => {
    it('ignores a wheel event with no Cmd or Ctrl held, so the page scrolls', () => {
        const { commits, tracker } = setup();

        for (let i = 0; i < 50; i++) expect(tracker.wheel(wheel(-100), i * 10)).toBe(false);

        expect(commits).toEqual([]);
    });

    it('claims Cmd + scroll and pinch events', () => {
        const { tracker } = setup();

        expect(tracker.wheel(wheel(-1, { metaKey: true }), 0)).toBe(true);
        expect(tracker.wheel(wheel(-1, { ctrlKey: true }), 1000)).toBe(true);
    });

    it('commits "in" for a pinch out (negative delta) with the pointer\'s place', () => {
        const { commits, tracker } = setup();

        for (let i = 0; i < 20; i++) tracker.wheel(wheel(-4, { ctrlKey: true }), i * 16);

        expect(commits).toEqual([{ direction: 'in', x: 40, y: 60 }]);
    });

    it('commits "out" for a pinch in (positive delta)', () => {
        const { commits, tracker } = setup();

        for (let i = 0; i < 20; i++) tracker.wheel(wheel(4, { ctrlKey: true }), i * 16);

        expect(commits.map((push) => push.direction)).toEqual(['out']);
    });

    it('takes a few events to commit, not one small one', () => {
        const { commits, tracker } = setup();

        tracker.wheel(wheel(-4, { ctrlKey: true }), 0);

        expect(commits).toEqual([]);
    });

    it('is one commit for a Cmd + scroll flick with a momentum tail of decaying events', () => {
        const { commits, tracker } = setup();
        let delta = 120;

        for (let t = 0; t < 900; t += 10) {
            tracker.wheel(wheel(-delta, { metaKey: true }), t);
            delta = Math.max(1, delta * 0.94);
        }

        expect(commits).toHaveLength(1);
    });

    it('is one commit for a pinch that goes on for two seconds', () => {
        const { commits, tracker } = setup();

        for (let t = 0; t < 2000; t += 16) tracker.wheel(wheel(-6, { ctrlKey: true }), t);

        expect(commits).toHaveLength(1);
    });

    it('commits again every PUSH_REPEAT_LOCK_MS of a push that goes on, with repeat', () => {
        const commits: Push[] = [];
        const tracker = createPush((push) => commits.push(push), { repeat: true });

        for (let t = 0; t < 2000; t += 16) tracker.wheel(wheel(-6, { ctrlKey: true }), t);

        expect(commits.length).toBeGreaterThan(2);
        expect(commits.length).toBeLessThanOrEqual(Math.ceil(2000 / PUSH_REPEAT_LOCK_MS) + 1);
    });

    it('commits again after the input has rested', () => {
        const { commits, tracker } = setup();

        for (let t = 0; t < 400; t += 16) tracker.wheel(wheel(-6, { ctrlKey: true }), t);
        for (let t = 0; t < 400; t += 16) tracker.wheel(wheel(-6, { ctrlKey: true }), 1000 + PUSH_IDLE_MS + t);

        expect(commits).toHaveLength(2);
    });

    it('drops a half-made push when the input rests', () => {
        const { commits, tracker } = setup();

        tracker.wheel(wheel(-30, { ctrlKey: true }), 0);
        tracker.wheel(wheel(-30, { ctrlKey: true }), 1000);

        expect(commits).toEqual([]);
    });

    it('lets a long run of small events add up while they keep coming', () => {
        const { commits, tracker } = setup();

        for (let t = 0; t < 1000; t += 100) tracker.wheel(wheel(-12, { ctrlKey: true }), t);

        expect(commits).toHaveLength(1);
    });

    it('counts a line-mode delta as 16 px', () => {
        const { commits, tracker } = setup();

        tracker.wheel(wheel(-1, { ctrlKey: true, deltaMode: 1 }), 0);
        tracker.wheel(wheel(-1, { ctrlKey: true, deltaMode: 1 }), 10);
        tracker.wheel(wheel(-1, { ctrlKey: true, deltaMode: 1 }), 20);

        expect(commits).toHaveLength(1);
    });
});
