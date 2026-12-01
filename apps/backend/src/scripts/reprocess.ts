#!/usr/bin/env node
/**
 * Reprocess documents' OCR and/or LLM analysis (force regeneration).
 *
 * Mirrors the authenticated POST /documents/:id/ocr/retry and
 * /documents/:id/reprocess-llm routes, but runnable directly with no auth for
 * ops/debugging. It enqueues real BullMQ jobs, so the workers must be running
 * (i.e. run it against an environment with a live backend + Redis).
 *
 * Usage (in the prod container, cwd = apps/backend/dist):
 *   docker exec reverie-backend sh -c 'cd apps/backend/dist && yarn run reprocess <documentId>'
 *   docker exec reverie-backend sh -c 'cd apps/backend/dist && node apps/backend/src/scripts/reprocess.js <documentId> --stage llm'
 *   docker exec reverie-backend sh -c 'cd apps/backend/dist && node apps/backend/src/scripts/reprocess.js --office'
 *
 * --office               : every Office document (Word, Excel, PowerPoint, ODF, RTF) that is not in the trash,
 *                          instead of one document.
 * --stage ocr  (default): re-run OCR; on success the OCR worker chains into LLM
 *                         automatically (so this is the full-pipeline reprocess).
 * --stage llm            : re-run LLM only, against the existing OCR text.
 */
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';
import { isOfficeFile } from '../services/thumbnail-strategy.js';

async function main(): Promise<void> {
    const argv = await yargs(hideBin(process.argv))
        .command('$0 [documentId]', 'Reprocess a document, or every Office document', (y) =>
            y.positional('documentId', { type: 'string', describe: 'Document UUID' }),
        )
        .option('office', { type: 'boolean', default: false, describe: 'Reprocess every Office document that is not in the trash' })
        .option('stage', {
            choices: ['ocr', 'llm'] as const,
            default: 'ocr' as const,
            describe: 'ocr = OCR then (chained) LLM; llm = LLM only on existing OCR text',
        })
        .check((args) => Boolean(args['documentId']) !== args.office || 'Give either a document ID or --office')
        .strict()
        .parseAsync();

    const documentId = argv['documentId'] as string | undefined;
    const { stage, office } = argv;

    // Import after argv parse so env.ts (which validates + can exit) loads lazily.
    const { db } = await import('../db/kysely.js');
    const { addOcrJob } = await import('../queues/ocr.queue.js');
    const { addLlmJob } = await import('../queues/llm.queue.js');
    const documents = db.selectFrom('documents').select(['id', 'user_id', 'file_path', 'mime_type', 'original_filename']);

    async function fetchTargets() {
        if (office) {
            const live = await documents.where('deleted_at', 'is', null).orderBy('created_at').execute();

            return live.filter((doc) => isOfficeFile(doc.mime_type, doc.original_filename));
        }

        const doc = await documents.where('id', '=', documentId!).executeTakeFirst();

        if (!doc) {
            throw new Error('Document not found: ' + documentId);
        }

        return [doc];
    }

    async function createJob(userId: string, targetId: string, jobType: 'ocr' | 'llm_summary'): Promise<string> {
        const job = await db
            .insertInto('processing_jobs')
            .values({ user_id: userId, job_type: jobType, target_type: 'document', target_id: targetId, status: 'pending' })
            .returning('id')
            .executeTakeFirstOrThrow();

        return job.id;
    }

    try {
        const targets = await fetchTargets();

        for (const doc of targets) {
            if (stage === 'ocr') {
                const jobId = await createJob(doc.user_id, doc.id, 'ocr');

                await addOcrJob({ documentId: doc.id, userId: doc.user_id, filePath: doc.file_path, forceReprocess: true }, jobId);
                await db.updateTable('documents').set({ ocr_status: 'pending' }).where('id', '=', doc.id).execute();

                console.log('Enqueued OCR reprocess (chains into LLM on success). document: ' + doc.id + ' job_id: ' + jobId);
            } else {
                await db.deleteFrom('llm_results').where('document_id', '=', doc.id).execute();
                await db.updateTable('documents').set({ llm_status: 'pending' }).where('id', '=', doc.id).execute();

                const jobId = await createJob(doc.user_id, doc.id, 'llm_summary');

                await addLlmJob({ documentId: doc.id, userId: doc.user_id }, jobId);

                console.log('Enqueued LLM reprocess. document: ' + doc.id + ' job_id: ' + jobId);
            }
        }

        console.log('Documents enqueued: ' + targets.length);
    } finally {
        await db.destroy();
    }
}

// BullMQ holds a Redis connection open, which keeps the event loop alive; exit explicitly once the jobs are persisted.
main().then(
    () => process.exit(0),
    (error) => {
        console.error('reprocess failed:', error instanceof Error ? error.message : error);
        process.exit(1);
    },
);
