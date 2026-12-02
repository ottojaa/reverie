import { DocumentSchema, PhotoEditSaveFieldsSchema, UuidSchema, VideoEditAcceptedSchema, type Document, type VideoEditAccepted } from '@reverie/shared';
import type { Multipart } from '@fastify/multipart';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { loadOpenDocument } from '../../services/document-access';
import { serializeDocumentDetail } from '../../services/document-detail';
import { revertEdit, saveEdit } from '../../services/photo-edit.service';
import { parseVideoEditBody, requestVideoEdit } from '../../services/video-edit.service';
import { discardUploadedFiles, receiveUploadedFile, type UploadedFile } from '../../utils/upload-files';

interface ReceivedEdit {
    file: UploadedFile | null;
    fields: Record<string, string>;
}

/**
 * Reads the multipart body into a temp file and the text fields, whatever order the client sent them in. Any other file
 * part is drained: an unread file stream would stall the iterator and hang the request.
 */
async function receiveEditParts(parts: AsyncIterableIterator<Multipart>): Promise<ReceivedEdit> {
    const received: ReceivedEdit = { file: null, fields: {} };

    try {
        for await (const part of parts) {
            if (part.type === 'file' && part.fieldname === 'file' && !received.file) {
                received.file = await receiveUploadedFile(part);
                continue;
            }

            if (part.type === 'file') {
                part.file.resume();
                continue;
            }

            if (typeof part.value === 'string') received.fields[part.fieldname] = part.value;
        }
    } catch (err) {
        if (received.file) await discardUploadedFiles([received.file]);

        throw err;
    }

    return received;
}

function parseRecipeField(raw: string | undefined): unknown {
    if (raw === undefined) return undefined;

    try {
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

export default async function (fastify: FastifyInstance) {
    // Save an edit: a photo's rendering is kept as the shown file with the original beside it; a video's trim is queued (requires authentication)
    fastify.put<{ Params: { id: string }; Reply: Document | VideoEditAccepted }>(
        '/documents/:id/edit',
        {
            preHandler: [fastify.authenticate],
            schema: {
                description:
                    'Save an edit. A photo (multipart: recipe, base_file_hash and its full-size rendering) answers 200 with the document; the first save keeps the original. ' +
                    'A video (JSON: a video_trim recipe, base_file_hash, as_copy?) answers 202 with the id of the job that cuts it.',
                consumes: ['multipart/form-data', 'application/json'],
                params: z.object({ id: UuidSchema }),
                response: { 200: DocumentSchema, 202: VideoEditAcceptedSchema },
            },
        },
        async function (request, reply) {
            const { document, locks } = await loadOpenDocument(fastify, request, request.params.id);

            if (!request.isMultipart()) {
                const body = parseVideoEditBody(document, request.body);
                const jobId = await requestVideoEdit(document.id, request.user.id, body);

                return reply.code(202).send({ job_id: jobId });
            }

            const { file, fields } = await receiveEditParts(request.parts());

            try {
                if (!file) return reply.badRequest('No file provided. Send multipart form with field "file".');

                const parsed = PhotoEditSaveFieldsSchema.safeParse({ recipe: parseRecipeField(fields['recipe']), base_file_hash: fields['base_file_hash'] });

                if (!parsed.success) return reply.badRequest('Invalid edit: send "recipe" (JSON) and "base_file_hash"');

                const updated = await saveEdit({
                    documentId: document.id,
                    userId: request.user.id,
                    file,
                    recipe: parsed.data.recipe,
                    baseFileHash: parsed.data.base_file_hash,
                });

                return await serializeDocumentDetail(updated, locks, request.user.id);
            } finally {
                // The stored file is moved out of the temp dir; this cleans up when something failed before that
                if (file) await discardUploadedFiles([file]);
            }
        },
    );

    // Revert an edit: the original is the shown file again (requires authentication)
    fastify.delete<{ Params: { id: string }; Reply: Document }>(
        '/documents/:id/edit',
        {
            preHandler: [fastify.authenticate],
            schema: {
                description: 'Revert a photo or video to its original, and cancel a trim in progress. Does nothing for a document that was not edited.',
                params: z.object({ id: UuidSchema }),
                response: { 200: DocumentSchema },
            },
        },
        async function (request) {
            const { document, locks } = await loadOpenDocument(fastify, request, request.params.id);
            const updated = await revertEdit(document.id, request.user.id);

            return serializeDocumentDetail(updated, locks, request.user.id);
        },
    );
}
