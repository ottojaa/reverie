import { buildDownloadUrl, buildFileUrl } from '@/lib/commonhelpers';
import { toDownloadName, type Document } from '@reverie/shared';

/**
 * Starts a download of each document. Navigating to the signed URL with ?download=1 makes the server answer with
 * Content-Disposition: attachment, which works on every browser (iOS Safari included) and streams without a blob.
 * The clicks are staggered so the browser does not collapse rapid downloads into just one.
 */
export function downloadDocuments(documents: Document[]): void {
    documents.forEach((document, index) => {
        const fileUrl = buildFileUrl(document.file_url);

        if (!fileUrl) return;

        window.setTimeout(() => {
            const a = window.document.createElement('a');

            a.href = buildDownloadUrl(fileUrl, toDownloadName(document));
            a.rel = 'noopener';
            a.click();
        }, index * 300);
    });
}
