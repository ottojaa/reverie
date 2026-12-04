import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { waitUpTo } from './wait.js';

describe('waitUpTo', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('gives what the work gives when it is quick', async () => {
        const result = waitUpTo(Promise.resolve('page'), 100);

        await expect(result).resolves.toBe('page');
    });

    it('gives up at the limit, not before', async () => {
        let isDone = false;
        const slow = new Promise<string>((resolve) => setTimeout(() => resolve('late'), 500));
        const result = waitUpTo(slow, 100).then((value) => {
            isDone = true;

            return value;
        });

        await vi.advanceTimersByTimeAsync(99);
        expect(isDone).toBe(false);

        await vi.advanceTimersByTimeAsync(1);
        await expect(result).resolves.toBeUndefined();
    });

    it('goes on when the work fails', async () => {
        await expect(waitUpTo(Promise.reject(new Error('Offline')), 100)).resolves.toBeUndefined();
    });
});
