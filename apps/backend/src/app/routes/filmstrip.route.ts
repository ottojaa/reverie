import { AppError, FilmstripQuerySchema, UuidSchema } from '@reverie/shared';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { loadOpenDocument } from '../../services/document-access';
import { isVideoMime } from '../../services/edit-errors';
import { fetchFilmstrip } from '../../services/filmstrip.service';

export default async function (fastify: FastifyInstance) {
    // The trimmer's filmstrip: evenly spaced frames of a video's original, as one image (requires authentication)
    fastify.get<{ Params: { id: string }; Querystring: z.infer<typeof FilmstripQuerySchema> }>(
        '/documents/:id/filmstrip',
        {
            preHandler: [fastify.authenticate],
            schema: {
                description: 'A JPEG strip of `count` evenly spaced frames of the video, side by side. A trimmed video shows its original.',
                params: z.object({ id: UuidSchema }),
                querystring: FilmstripQuerySchema,
            },
        },
        async function (request, reply) {
            const { document, locks } = await loadOpenDocument(fastify, request, request.params.id);

            if (!isVideoMime(document.mime_type)) throw new AppError(415, 'NOT_A_VIDEO', 'Only videos have a filmstrip');

            const { count, v } = request.query;
            const sourceHash = document.original_file_hash ?? document.file_hash;

            // The strip belongs to the original named by `v`; a client holding another version gets a 404, not other frames under a year-long cache key.
            if (v !== undefined && !sourceHash.startsWith(v)) return reply.notFound('Filmstrip is for another video');

            // Without `v` the strip is revalidated each time; the source hash and the count name it, so an unchanged one answers 304.
            const etag = `"${sourceHash.slice(0, 16)}-${count}"`;

            if (v === undefined && request.headers['if-none-match'] === etag && !locks.isPrivate(document.folder_id)) {
                return reply.header('ETag', etag).header('Cache-Control', 'no-cache').code(304).send();
            }

            const strip = await fetchFilmstrip(document, count);

            reply.header('Content-Type', 'image/jpeg');
            // A private strip must not outlive its lock in a browser or app disk cache.
            const cacheControl = locks.isPrivate(document.folder_id)
                ? 'private, no-store'
                : v === undefined
                  ? 'no-cache'
                  : 'private, max-age=31536000, immutable';

            if (v === undefined) reply.header('ETag', etag);

            return reply.header('Cache-Control', cacheControl).send(strip);
        },
    );
}
