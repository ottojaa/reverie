import { randomUUID } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

// The config reads the environment as it is imported, so this file's own Redis starts, and sets it, just before.
const queueTest = vi.hoisted(() => ({}) as { env: QueueEnv });

vi.mock('../config/env', async (importOriginal) => {
    queueTest.env = await (await import('../testing/queue-env.js')).startQueueEnv();
    Object.assign(process.env, {
        OCR_ENGINE: 'paddleocr',
        PYTHON_PATH: join(__dirname, '../testing/fake-ocr-runner.mjs'),
    });

    return importOriginal();
});

vi.mock('../db/kysely', async () => ({ db: (await import('../testing/db-proxy.js')).dbProxy.db }));

// Starting the OCR client kills leftover runners by path; a test must not touch processes on this machine. The test
// database starts through the same function, so everything else goes through.
vi.mock('child_process', async (importOriginal) => {
    const actual = await importOriginal<typeof import('child_process')>();
    const execFileSync = (file: string, args: string[], options: ExecFileSyncOptions) => (file === 'pkill' ? '' : actual.execFileSync(file, args, options));

    return { ...actual, execFileSync };
});

import type { Worker } from 'bullmq';
import type { ExecFileSyncOptions } from 'child_process';
import { sql, type Kysely } from 'kysely';
import type { Database } from '../db/schema';
import { checkLlmEligibility } from '../llm/eligibility';
import { shutdownPaddleOcr } from '../ocr/paddleocr.client';
import { addOcrJob, closeAllQueues, getLlmQueue } from '../queues';
import { dbProxy } from '../testing/db-proxy.js';
import { HAS_LIBREOFFICE, NO_LIBREOFFICE_REASON, OFFICE_FIXTURES, readOfficeFixture } from '../testing/libreoffice';
import { toPdf } from '../testing/pdf-fixture';
import type { QueueEnv } from '../testing/queue-env.js';
import { seedDocument, seedUser } from '../testing/seed.js';
import { createTestDatabase, type TestDatabase } from '../testing/test-database.js';
import { describeDb } from '../testing/tool-world.js';
import { createOcrWorker } from './ocr.worker';

const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/** Office files through the real OCR worker, up to the AI job it queues. */
describeDb('OCR of Office documents', () => {
    let database: TestDatabase;
    let db: Kysely<Database>;
    let userId: string;
    let worker: Worker | undefined;
    const realBinary = process.env['LIBREOFFICE_BIN'];

    beforeAll(async () => {
        database = await createTestDatabase();
        dbProxy.use(database.db);
        db = database.db;
        userId = await seedUser(db, 'owner');
        await mkdir(queueTest.env.storageRoot, { recursive: true });
        worker = createOcrWorker();
    }, 60_000);
    afterAll(async () => {
        // Optional: a failed start must still stop this file's Redis.
        await worker?.close();
        await shutdownPaddleOcr();
        await closeAllQueues();
        await database?.close();
        await queueTest.env.stop();
    });

    /** Stores a file as an upload does and queues its OCR; returns the document's id. */
    async function upload(name: string, mime: string, content: Buffer): Promise<string> {
        const path = randomUUID() + '-' + name;
        const documentId = await seedDocument(db, { userId, name, mime, statuses: { ocr: 'pending', llm: 'pending' } });

        await writeFile(join(queueTest.env.storageRoot, path), content);
        await db.updateTable('documents').set({ file_path: path }).where('id', '=', documentId).execute();
        const { id } = await db
            .insertInto('processing_jobs')
            .values({ user_id: userId, job_type: 'ocr', target_type: 'document', target_id: documentId, status: 'pending' })
            .returning('id')
            .executeTakeFirstOrThrow();
        await addOcrJob({ documentId, userId, filePath: path }, id);

        return documentId;
    }

    /** Waits for the OCR job to finish: the document after it, its text, and what was queued for the AI step. */
    async function waitForOcr(documentId: string) {
        // The text is embedded last, after the search text is built; the job row turns complete only after that.
        await vi.waitFor(
            async () => {
                const job = await db
                    .selectFrom('processing_jobs')
                    .select('status')
                    .where('target_id', '=', documentId)
                    .where('job_type', '=', 'ocr')
                    .executeTakeFirstOrThrow();

                expect(job.status).toBe('complete');
            },
            { timeout: 120_000, interval: 50 },
        );

        const document = await db.selectFrom('documents').selectAll().where('id', '=', documentId).executeTakeFirstOrThrow();
        const ocr = await db.selectFrom('ocr_results').selectAll().where('document_id', '=', documentId).executeTakeFirstOrThrow();
        const queued = (await getLlmQueue().getJobs(['waiting'])).filter((job) => job.data.documentId === documentId);

        return { document, ocr, queued };
    }

    async function isFoundBySearch(documentId: string, word: string): Promise<boolean> {
        const found = await db
            .selectFrom('documents')
            .select('id')
            .where('id', '=', documentId)
            .where(sql<boolean>`search_vector @@ plainto_tsquery('simple', ${word}) OR search_vector @@ plainto_tsquery('english', ${word})`)
            .executeTakeFirst();

        return found !== undefined;
    }

    describe('converted by a stand-in', () => {
        beforeAll(() => {
            vi.stubEnv('LIBREOFFICE_BIN', join(__dirname, '../testing/fake-soffice.mjs'));
        });
        afterAll(() => {
            vi.stubEnv('LIBREOFFICE_BIN', realBinary);
        });

        it.each([
            { name: 'letter.doc', mime: 'application/msword' },
            { name: 'budget.xls', mime: 'application/vnd.ms-excel' },
            { name: 'talk.ppt', mime: 'application/vnd.ms-powerpoint' },
            { name: 'report.docx', mime: DOCX },
            { name: 'notes.odt', mime: 'application/vnd.oasis.opendocument.text' },
            { name: 'generic.docx', mime: 'application/octet-stream' },
        ])(
            "stores the converted PDF's text for $name, makes it findable and queues the AI step",
            async ({ name, mime }) => {
                const { document, ocr, queued } = await waitForOcr(await upload(name, mime, toPdf(['Aurora ledger'])));

                expect(ocr).toMatchObject({ raw_text: 'Aurora ledger', ocr_engine: 'office_text', confidence_score: 100 });
                expect(document).toMatchObject({ ocr_status: 'complete', llm_status: 'pending', has_meaningful_text: true });
                expect(checkLlmEligibility(document, ocr, { isPrivate: false, vision: true })).toMatchObject({ processingType: 'text_summary' });
                expect(queued).toHaveLength(1);
                expect(await isFoundBySearch(document.id, 'Aurora')).toBe(true);
            },
            40_000,
        );

        it('sends a document with no text at all to text recognition, like a scanned PDF', async () => {
            const { ocr } = await waitForOcr(await upload('pictures.pptx', 'application/vnd.ms-powerpoint', toPdf([''])));

            expect(JSON.parse(ocr.raw_text)).toHaveProperty('image_path', expect.stringMatching(/\.pdf$/));
        }, 40_000);

        it.each([
            { content: 'crash', message: 'LibreOffice conversion failed: exit code 1: source file could not be loaded' },
            { content: 'silent', message: 'LibreOffice produced no PDF output' },
        ])(
            'marks the step failed when the conversion ends "$content"',
            async ({ content, message }) => {
                const documentId = await upload('broken.docx', DOCX, Buffer.from(content));

                await vi.waitFor(
                    async () => {
                        const row = await db
                            .selectFrom('documents')
                            .innerJoin('processing_jobs', 'processing_jobs.target_id', 'documents.id')
                            .select(['documents.ocr_status', 'processing_jobs.status', 'processing_jobs.error_message'])
                            .where('documents.id', '=', documentId)
                            .executeTakeFirstOrThrow();

                        expect(row).toEqual({ ocr_status: 'failed', status: 'failed', error_message: message });
                    },
                    { timeout: 60_000, interval: 100 },
                );
            },
            80_000,
        );
    });

    describe.skipIf(!HAS_LIBREOFFICE)(`converted by LibreOffice (${NO_LIBREOFFICE_REASON})`, () => {
        it.each(OFFICE_FIXTURES)(
            'gives $name its text, which makes it eligible for the AI step',
            async ({ name, mime, words }) => {
                const { document, ocr, queued } = await waitForOcr(await upload(name, mime, readOfficeFixture(name)));

                for (const word of words) expect(ocr.raw_text).toContain(word);

                expect(checkLlmEligibility(document, ocr, { isPrivate: false, vision: true })).toMatchObject({ processingType: 'text_summary' });
                expect(queued).toHaveLength(1);
                expect(await isFoundBySearch(document.id, words[0]!)).toBe(true);
            },
            180_000,
        );
    });
});
