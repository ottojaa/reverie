import type { Document } from '@reverie/shared';
import { db } from '../db/kysely';
import type { Document as DbDocument } from '../db/schema';
import { loadDocumentTags } from '../taught-labels/taught-labels.repository';
import { serializeDocument } from './document-serializer';
import type { FolderLocks } from './folder-locks';

/** The document as `GET /documents/:id` shows it: the list fields plus LLM result, photo and video metadata, edit and tags. */
export async function serializeDocumentDetail(doc: DbDocument, locks: FolderLocks, userId: string): Promise<Document> {
    const [llmResult, photoMeta, videoMeta, tags] = await Promise.all([
        db.selectFrom('llm_results').selectAll().where('document_id', '=', doc.id).executeTakeFirst(),
        db.selectFrom('photo_metadata').selectAll().where('document_id', '=', doc.id).executeTakeFirst(),
        db.selectFrom('video_metadata').selectAll().where('document_id', '=', doc.id).executeTakeFirst(),
        loadDocumentTags(db, userId, doc.id),
    ]);

    return { ...(await serializeDocument(doc, locks, llmResult, photoMeta ?? null, videoMeta ?? null)), tags };
}
