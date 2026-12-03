import { buildDownloadUrl, buildFileUrl } from '@/lib/commonhelpers';
import { toDownloadName, type Document } from '@reverie/shared';

/** Saves a document's file through its signed URL, which the server answers as an attachment. */
export function downloadDocument(document: Pick<Document, 'file_url' | 'original_filename' | 'mime_type' | 'is_edited'>) {
    const fileUrl = buildFileUrl(document.file_url);

    if (!fileUrl) return;

    const a = window.document.createElement('a');
    a.href = buildDownloadUrl(fileUrl, toDownloadName(document));
    a.rel = 'noopener';
    a.click();
}
