import { DocumentSchema, PhotoEditSaveFieldsSchema, UuidSchema, type Document } from '@reverie/shared';
import type { Multipart } from '@fastify/multipart';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { loadOpenDocument } from '../../services/document-access';
import { serializeDocumentDetail } from '../../services/document-detail';
import { revertEdit, saveEdit } from '../../services/photo-edit.service';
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
    // Save an edit: keep the rendering as the shown file and the original beside it (requires authentication)
    fastify.put<{ Params: { id: string }; Reply: Document }>(
        '/documents/:id/edit',
        {
            preHandler: [fastify.authenticate],
            schema: {
                description: 'Save an edit of a photo: the recipe and its full-size rendering. The first save keeps the original.',
                consumes: ['multipart/form-data'],
                params: z.object({ id: UuidSchema }),
                response: { 200: DocumentSchema },
            },
        },
        async function (request, reply) {
            const { document, locks } = await loadOpenDocument(fastify, request, request.params.id);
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
                description: 'Revert a photo to its original. Does nothing for a photo that was not edited.',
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
