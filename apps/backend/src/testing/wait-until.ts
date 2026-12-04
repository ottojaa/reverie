import { vi } from 'vitest';
import { getCurrentTest } from 'vitest/suite';

/** Room left for the failure to be reported by the check itself rather than by the test's own timeout. */
const MARGIN_MS = 500;
const POLL_MS = 20;

/**
 * Waits until `check` stops throwing and gives back what it returned, so a test waits for the thing it expects
 * (a job finished, a lock taken) and never for a time. It fails only if that never happens: the deadline is the running
 * test's own timeout less a margin, so the failure shows the last thing `check` threw. (`vi.waitFor` alone gives up
 * after one second, which a busy machine can pass.) To prove something did NOT happen, first wait for what shows the work
 * finished, then assert the absence.
 */
export function waitUntil<T>(check: () => T | Promise<T>): Promise<T> {
    const timeout = Math.max(1000, (getCurrentTest()?.timeout ?? 5000) - MARGIN_MS);

    return vi.waitFor(check, { timeout, interval: POLL_MS });
}
