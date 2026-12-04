import { DelayedError, type Queue } from 'bullmq';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { delayBackfillJob, isQueuesBusy } from './backfill-gate';

const toQueue = (counts: Record<string, number>) => ({ getJobCounts: async () => counts }) as unknown as Queue;
const idle = { waiting: 0, prioritized: 0, active: 0 };

describe('isQueuesBusy', () => {
    it('is quiet when only the backfill job itself is active', async () => {
        expect(await isQueuesBusy([toQueue(idle)], toQueue({ ...idle, active: 1 }))).toBe(false);
    });

    it.each(['waiting', 'prioritized', 'active'])('is busy for another queue with a %s job', async (state) => {
        expect(await isQueuesBusy([toQueue({ ...idle, [state]: 1 })], toQueue({ ...idle, active: 1 }))).toBe(true);
    });

    it('is busy for more work in its own queue, queued (prioritised too) or running', async () => {
        expect(await isQueuesBusy([], toQueue({ ...idle, waiting: 1, active: 1 }))).toBe(true);
        expect(await isQueuesBusy([], toQueue({ ...idle, prioritized: 2, active: 1 }))).toBe(true);
        expect(await isQueuesBusy([], toQueue({ ...idle, active: 2 }))).toBe(true);
    });
});

describe('delayBackfillJob', () => {
    const NOW = new Date('2026-01-01T00:00:00Z');

    // Only the clock is frozen: the job is moved to "now + delay", which a real clock would make a guess about the machine's speed.
    beforeEach(() => {
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(NOW);
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    const stubJob = () => ({ updateData: vi.fn().mockResolvedValue(undefined), moveToDelayed: vi.fn().mockResolvedValue(undefined) });

    it('stores the next data and moves the job to delayed, throwing DelayedError', async () => {
        const job = stubJob();

        await expect(delayBackfillJob(job, { after: 'doc-9' }, 30_000, 'token')).rejects.toBeInstanceOf(DelayedError);

        expect(job.updateData).toHaveBeenCalledWith({ after: 'doc-9' });
        expect(job.moveToDelayed).toHaveBeenCalledWith(NOW.getTime() + 30_000, 'token');
    });

    it('leaves the data alone when there is no next data', async () => {
        const job = stubJob();

        await expect(delayBackfillJob(job, null, 30_000, 'token')).rejects.toBeInstanceOf(DelayedError);

        expect(job.updateData).not.toHaveBeenCalled();
        expect(job.moveToDelayed).toHaveBeenCalledOnce();
    });
});
