/** A small PDF with one page per string, each carrying that text in its text layer; an empty string is a blank page. ASCII only. */
export function toPdf(pages: string[]): Buffer {
    const fontId = 3;
    const pageIds = pages.map((_, index) => 4 + index * 2);
    const objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        `<< /Type /Pages /Kids [${pageIds.map((id) => id + ' 0 R').join(' ')}] /Count ${pages.length} >>`,
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    ];

    pages.forEach((text, index) => {
        const stream = text ? `BT /F1 12 Tf 72 720 Td (${text}) Tj ET` : '';
        const resources = `<< /Font << /F1 ${fontId} 0 R >> >>`;

        objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources ${resources} /Contents ${pageIds[index]! + 1} 0 R >>`);
        objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
    });

    let pdf = '%PDF-1.4\n';
    const offsets = objects.map((body, index) => {
        const offset = pdf.length;

        pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;

        return offset;
    });
    const entries = offsets.map((offset) => String(offset).padStart(10, '0') + ' 00000 n \n').join('');
    const xref = pdf.length;

    pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${entries}`;
    pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

    return Buffer.from(pdf, 'latin1');
}
