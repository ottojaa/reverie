/** The most pages read, as many as the OCR runner reads from a PDF (`PDF_PAGE_LIMIT` in ocr_runner.py). */
const PAGE_LIMIT = 50;

/** The text a PDF carries, page by page; '' when it carries none. Nothing is recognised from pictures. */
export async function extractPdfTextLayer(pdf: Buffer): Promise<string> {
    // pdfjs is ESM-only, use dynamic import
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    // A copy: pdfjs takes over the bytes it is given.
    const loading = getDocument({ data: new Uint8Array(pdf), isEvalSupported: false });

    try {
        const document = await loading.promise;
        const pages: string[] = [];

        for (let pageNumber = 1; pageNumber <= Math.min(document.numPages, PAGE_LIMIT); pageNumber++) {
            const page = await document.getPage(pageNumber);
            const { items } = await page.getTextContent();
            const text = items.map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : '') : '')).join('');

            // Postgres text cannot hold a NUL, which an unmapped glyph can come out as.
            pages.push(text.replaceAll('\u0000', '').trim());
        }

        return pages.filter(Boolean).join('\n\n');
    } finally {
        await loading.destroy();
    }
}
