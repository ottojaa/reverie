import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { waitUntil } from '../testing/wait-until';
import type { Rung } from './ladder';
import { storeSet, type SetWriter } from './store-set';

const SEGMENTS = Array.from({ length: 12 }, (_, i) => `v720/seg_${String(i).padStart(3, '0')}.m4s`);
const FILES = ['master.m3u8', 'v720/index.m3u8', ...SEGMENTS];
const RUNGS: Rung[] = [{ name: 720, width: 1280, height: 720, bitrate: 3_000_000, maxrate: 3_200_000, bufsize: 6_000_000 }];

/** The files written before the master. */
const OTHERS = FILES.length - 1;

/** Mirrors WRITE_CONCURRENCY in store-set.ts: how many files the set may have being written at once. */
const WRITE_CONCURRENCY = 4;

/** Each file is as many bytes as its place in the list, so a total shows whether every file was counted once. */
const BYTES = FILES.reduce((sum, _, i) => sum + i + 1, 0);

describe('storing a rendition set', () => {
    let outDir: string;

    beforeAll(async () => {
        outDir = await mkdtemp(join(tmpdir(), 'reverie-store-set-test-'));

        for (const [i, file] of FILES.entries()) {
            await mkdir(dirname(join(outDir, file)), { recursive: true });
            await writeFile(join(outDir, file), 'x'.repeat(i + 1));
        }
    });
    afterAll(async () => {
        await rm(outDir, { recursive: true, force: true });
    });

    /**
     * A writer whose writes stay held until the test lets each one end, in the order it chooses (newest first, so later
     * writes overtake earlier ones), recording what it saw. Nothing here waits on time.
     */
    function createGatedWriter() {
        const seen = { started: [] as string[], done: [] as string[], running: 0, most: 0 };
        const held: { path: string; release: () => void; fail: () => void }[] = [];
        const writer: SetWriter = {
            writeFile: (path) =>
                new Promise<void>((resolve, reject) => {
                    seen.started.push(path);
                    seen.most = Math.max(seen.most, ++seen.running);

                    function leave() {
                        held.splice(held.indexOf(entry), 1);
                        seen.running--;
                    }

                    const entry = {
                        path,
                        release: () => {
                            leave();
                            seen.done.push(path);
                            resolve();
                        },
                        fail: () => {
                            leave();
                            reject(new Error('Disk full: ' + path));
                        },
                    };

                    held.push(entry);
                }),
        };

        return { writer, seen, held };
    }

    /** Waits until the writer is holding at least `count` writes (they only start once the file has been read from disk). */
    function waitForHeld(gate: ReturnType<typeof createGatedWriter>, count: number) {
        return waitUntil(() => expect(gate.held.length).toBeGreaterThanOrEqual(count));
    }

    /** One turn of the event loop: every promise continuation already queued has run when it returns. Not a wait on time. */
    function flushContinuations() {
        return new Promise<void>((resolve) => setImmediate(resolve));
    }

    /** Lets every write end, newest first, until the run has ended. */
    async function releaseUntilSettled(gate: ReturnType<typeof createGatedWriter>, run: Promise<unknown>) {
        let settled = false;

        void run.then(
            () => (settled = true),
            () => (settled = true),
        );

        while (!settled) {
            await waitUntil(() => settled || expect(gate.held.length).toBeGreaterThan(0));
            gate.held.at(-1)?.release();
        }
    }

    it('writes several files at once, never more than the limit, and the master only after every other has been written', async () => {
        const gate = createGatedWriter();
        const run = storeSet(gate.writer, outDir, 'hash', RUNGS);

        // With n files still to end, the writer holds min(limit, n) of them: the limit is reached, kept full, and never passed.
        for (let ended = 0; ended < OTHERS; ended++) {
            await waitForHeld(gate, Math.min(WRITE_CONCURRENCY, OTHERS - ended));
            expect(gate.held.length).toBeLessThanOrEqual(WRITE_CONCURRENCY);
            gate.held.at(-1)!.release();
        }

        // Only the master is left, and it is started after every other file has ended.
        await waitForHeld(gate, 1);
        expect(gate.held.map((entry) => entry.path)).toEqual(['transcode/hash/master.m3u8']);
        expect(gate.seen.done).toHaveLength(OTHERS);
        gate.held[0]!.release();

        const stored = await run;

        expect(gate.seen.most).toBe(WRITE_CONCURRENCY);
        expect(gate.seen.done).not.toEqual(gate.seen.started);
        expect(gate.seen.started.at(-1)).toBe('transcode/hash/master.m3u8');
        expect(gate.seen.done.at(-1)).toBe('transcode/hash/master.m3u8');
        expect(gate.seen.done).toHaveLength(FILES.length);
        expect(stored.files.at(-1)).toBe('transcode/hash/master.m3u8');
        expect([...stored.files].sort()).toEqual(FILES.map((file) => 'transcode/hash/' + file).sort());
        expect(stored.totalBytes).toBe(BYTES);
        // Everything but the master's one byte is in the rung's folder.
        expect(stored.rungs).toEqual([{ width: 1280, height: 720, bytes: BYTES - 1 }]);
    });

    it('lists the files in the same order however the writes end', async () => {
        const gate = createGatedWriter();
        const run = storeSet(gate.writer, outDir, 'hash', RUNGS);

        await releaseUntilSettled(gate, run);
        const instant = await storeSet({ writeFile: async () => {} }, outDir, 'hash', RUNGS);

        expect(gate.seen.done).not.toEqual(gate.seen.started);
        expect((await run).files).toEqual(instant.files);
    });

    it('writes no master and starts nothing more after a failure, and rejects only once the running writes have ended', async () => {
        const gate = createGatedWriter();
        const failure = vi.fn();
        let settled = false;
        const run = storeSet(gate.writer, outDir, 'hash', RUNGS).catch(failure);

        void run.then(() => (settled = true));
        await waitForHeld(gate, WRITE_CONCURRENCY);
        const [failing, ...running] = [...gate.held];

        failing!.fail();
        await flushContinuations();

        // The failure has been delivered, yet three writes are still running, so the set has not rejected.
        expect(settled).toBe(false);
        expect(gate.seen.running).toBe(WRITE_CONCURRENCY - 1);

        for (const write of running.reverse()) write.release();

        await waitUntil(() => expect(settled).toBe(true));

        expect(failure).toHaveBeenCalledWith(new Error('Disk full: ' + failing!.path));
        expect(gate.seen.running).toBe(0);
        expect(gate.seen.started).toHaveLength(WRITE_CONCURRENCY);
        expect(gate.seen.started).not.toContain('transcode/hash/master.m3u8');
    });
});
