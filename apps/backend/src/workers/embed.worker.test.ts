import { DelayedError, UnrecoverableError } from 'bullmq';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MlRejectedError, MlUnavailableError } from '../embeddings/ml.client';

vi.mock('../db/kysely', () => ({ db: {} }));
vi.mock('../embeddings/embedding.service', () => ({ embedDocumentText: vi.fn(), embedDocumentImage: vi.fn(), toModelRef: vi.fn() }));
vi.mock('../media/media-read', () => ({ readDocumentMedia: vi.fn(), findDocumentsMissingMediaRead: vi.fn() }));
vi.mock('../services/storage.service', () => ({ getStorageService: () => ({}) }));

import { embedDocumentImage, embedDocumentText } from '../embeddings/embedding.service';
import { readDocumentMedia } from '../media/media-read';
import { rescheduleBackfill, runEmbedJob, type EmbedWorkerDeps } from './embed.worker';

const settleKind = vi.fn().mockResolvedValue(undefined);
const scanDuplicates = vi.fn().mockResolvedValue(0);
const deps = { settleKind, scanDuplicates } as unknown as EmbedWorkerDeps;

describe('embed jobs', () => {
    it('lets BullMQ retry while reverie-ml is down: the error passes through unchanged', async () => {
        const error = new MlUnavailableError('down');

        vi.mocked(embedDocumentText).mockRejectedValueOnce(error);
        vi.mocked(embedDocumentImage).mockRejectedValueOnce(error);

        await expect(runEmbedJob(deps, 'embed-text', 'doc')).rejects.toBe(error);
        await expect(runEmbedJob(deps, 'embed-image', 'doc')).rejects.toBe(error);
    });

    it('stops retrying an image that reverie-ml refuses', async () => {
        vi.mocked(embedDocumentImage).mockRejectedValueOnce(new MlRejectedError('undecodable'));

        await expect(runEmbedJob(deps, 'embed-image', 'doc')).rejects.toBeInstanceOf(UnrecoverableError);
    });

    it('routes each job name to its embedder', async () => {
        vi.mocked(embedDocumentText).mockResolvedValueOnce('embedded');
        vi.mocked(embedDocumentImage).mockResolvedValueOnce('embedded');

        await runEmbedJob(deps, 'embed-text', 'a');
        await runEmbedJob(deps, 'embed-image', 'b');

        expect(embedDocumentText).toHaveBeenCalledWith(deps, 'a');
        expect(embedDocumentImage).toHaveBeenCalledWith(deps, 'b');
    });

    it('settles the image kind after an image embed, but not after a text embed', async () => {
        settleKind.mockClear();
        vi.mocked(embedDocumentText).mockResolvedValueOnce('embedded');
        vi.mocked(embedDocumentImage).mockResolvedValueOnce('unchanged');

        await runEmbedJob(deps, 'embed-text', 'a');

        expect(settleKind).not.toHaveBeenCalled();

        await runEmbedJob(deps, 'embed-image', 'b');

        expect(settleKind).toHaveBeenCalledWith('b');
    });

    it('scans for duplicates after an image embed, not after a text embed', async () => {
        scanDuplicates.mockClear();
        vi.mocked(embedDocumentText).mockResolvedValueOnce('embedded');
        vi.mocked(embedDocumentImage).mockResolvedValueOnce('embedded');

        await runEmbedJob(deps, 'embed-text', 'a');

        expect(scanDuplicates).not.toHaveBeenCalled();

        await runEmbedJob(deps, 'embed-image', 'b');

        expect(scanDuplicates).toHaveBeenCalledWith('b');
    });

    it('keeps the embed job done when the duplicate scan after it fails: the backfill scans it later', async () => {
        scanDuplicates.mockRejectedValueOnce(new Error('pgvector is busy'));
        vi.mocked(embedDocumentImage).mockResolvedValueOnce('embedded');

        await expect(runEmbedJob(deps, 'embed-image', 'b')).resolves.toBe('embedded');
    });

    it('runs a scan-duplicates job without embedding or classifying anything, and lets its failure retry the job', async () => {
        scanDuplicates.mockClear();
        settleKind.mockClear();
        vi.mocked(embedDocumentImage).mockClear();

        await runEmbedJob(deps, 'scan-duplicates', 'c');

        expect(scanDuplicates).toHaveBeenCalledWith('c');
        expect(embedDocumentImage).not.toHaveBeenCalled();
        expect(settleKind).not.toHaveBeenCalled();

        const error = new Error('database restarting');

        scanDuplicates.mockRejectedValueOnce(error);

        await expect(runEmbedJob(deps, 'scan-duplicates', 'c')).rejects.toBe(error);
    });

    it('settles a classify-image job without embedding anything', async () => {
        settleKind.mockClear();
        vi.mocked(embedDocumentImage).mockClear();

        await runEmbedJob(deps, 'classify-image', 'c');

        expect(settleKind).toHaveBeenCalledWith('c');
        expect(embedDocumentImage).not.toHaveBeenCalled();
    });

    it('reads the camera columns for a read-camera job and then settles the kind with the new facts', async () => {
        settleKind.mockClear();
        vi.mocked(readDocumentMedia).mockResolvedValueOnce('read');
        vi.mocked(embedDocumentImage).mockClear();

        await runEmbedJob(deps, 'read-camera', 'e');

        expect(readDocumentMedia).toHaveBeenCalledWith(deps, 'e');
        expect(settleKind).toHaveBeenCalledWith('e');
        expect(embedDocumentImage).not.toHaveBeenCalled();
    });

    it('settles after a missing file too (the image is final), but not for a document that is gone or is no media', async () => {
        settleKind.mockClear();
        vi.mocked(readDocumentMedia).mockResolvedValueOnce('no-file').mockResolvedValueOnce('no-document').mockResolvedValueOnce('no-media');

        await runEmbedJob(deps, 'read-camera', 'f');
        expect(settleKind).toHaveBeenCalledTimes(1);

        await runEmbedJob(deps, 'read-camera', 'g');
        await runEmbedJob(deps, 'read-camera', 'h');
        expect(settleKind).toHaveBeenCalledTimes(1);
    });

    it('does not classify again an image that already had its camera columns, nor a video: reading their facts changes no verdict', async () => {
        settleKind.mockClear();
        vi.mocked(readDocumentMedia).mockResolvedValueOnce('refreshed').mockResolvedValueOnce('video');

        await runEmbedJob(deps, 'read-camera', 'i');
        await runEmbedJob(deps, 'read-camera', 'j');

        expect(settleKind).not.toHaveBeenCalled();
    });

    it('retries the job when the kind cannot be settled because reverie-ml went away', async () => {
        const error = new MlUnavailableError('down');

        vi.mocked(embedDocumentImage).mockResolvedValueOnce('embedded');
        settleKind.mockRejectedValueOnce(error);

        await expect(runEmbedJob(deps, 'embed-image', 'd')).rejects.toBe(error);
    });
});

const DELAYS = { pageMs: 20_000, reconcileMs: 6 * 3_600_000 };

describe('backfill rescheduling', () => {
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

    it('stores the cursor, moves the same job to delayed and signals DelayedError instead of completing', async () => {
        const job = stubJob();
        const cursor = { stage: 'text', after: 'doc-9' } as const;

        await expect(rescheduleBackfill(job, { kind: 'next', cursor }, DELAYS, 'token')).rejects.toBeInstanceOf(DelayedError);

        expect(job.updateData).toHaveBeenCalledWith({ cursor });
        expect(job.moveToDelayed).toHaveBeenCalledWith(NOW.getTime() + DELAYS.pageMs, 'token');
    });

    it('waits without moving the cursor when ML is not ready or the queues are busy', async () => {
        const job = stubJob();

        await expect(rescheduleBackfill(job, { kind: 'wait', reason: 'ml-not-ready' }, DELAYS, 'token')).rejects.toBeInstanceOf(DelayedError);

        expect(job.updateData).not.toHaveBeenCalled();
        expect(job.moveToDelayed).toHaveBeenCalledOnce();
    });

    it('starts over after the reconcile interval when the library is done', async () => {
        const job = stubJob();

        await expect(rescheduleBackfill(job, { kind: 'done' }, DELAYS, 'token')).rejects.toBeInstanceOf(DelayedError);

        expect(job.updateData).toHaveBeenCalledWith({ cursor: { stage: 'text', after: null } });
        expect(job.moveToDelayed).toHaveBeenCalledWith(NOW.getTime() + DELAYS.reconcileMs, 'token');
    });
});
