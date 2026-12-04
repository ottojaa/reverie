import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { promisify } from 'node:util';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { NonRetryableJobError } from '../jobs/job.types';
import { extractPdfTextLayer } from '../ocr/pdf-text-layer';
import { HAS_LIBREOFFICE, OFFICE_FIXTURES, readOfficeFixture } from '../testing/libreoffice';
import { toPdf } from '../testing/pdf-fixture';
import { waitUntil } from '../testing/wait-until';
import { convertOfficeToPdf } from './office-convert';

/** The file saved by LibreOffice in another format. */
async function saveAs(file: Buffer, name: string, format: string): Promise<Buffer> {
    const dir = await mkdtemp(join(tmpdir(), 'reverie-office-format-'));
    const input = join(dir, name);

    try {
        await writeFile(input, file);
        const profile = `-env:UserInstallation=file://${join(dir, 'profile')}`;

        await promisify(execFile)(process.env['LIBREOFFICE_BIN'] ?? 'soffice', ['--headless', profile, '--convert-to', format, '--outdir', dir, input]);

        return await readFile(input.replace(extname(name), '.' + format));
    } finally {
        await rm(dir, { recursive: true, force: true });
    }
}

function isRunning(pid: number): boolean {
    try {
        process.kill(pid, 0);

        return true;
    } catch {
        return false;
    }
}

describe('extractPdfTextLayer', () => {
    it("reads every page's text and leaves out blank pages", async () => {
        expect(await extractPdfTextLayer(toPdf(['First page', '', 'Third page']))).toBe('First page\n\nThird page');
    });

    it('gives nothing for a PDF without text', async () => {
        expect(await extractPdfTextLayer(toPdf(['']))).toBe('');
    });

    it('reads the first 50 pages', async () => {
        const text = await extractPdfTextLayer(toPdf(Array.from({ length: 52 }, (_, index) => `Page ${index + 1}.`)));

        expect(text).toContain('Page 50.');
        expect(text).not.toContain('Page 51.');
    });

    it('leaves the given bytes as they were', async () => {
        const pdf = toPdf(['Kept']);
        const before = Buffer.from(pdf);

        await extractPdfTextLayer(pdf);

        expect(pdf.equals(before)).toBe(true);
    });
});

describe('convertOfficeToPdf', () => {
    let dir: string;

    beforeAll(async () => {
        dir = await mkdtemp(join(tmpdir(), 'reverie-office-test-'));
    });
    afterAll(async () => {
        await rm(dir, { recursive: true, force: true });
    });
    // Each test starts from the fake converter and puts the real environment back, whatever order the tests run in.
    beforeEach(() => {
        vi.stubEnv('LIBREOFFICE_BIN', join(__dirname, '../testing/fake-soffice.mjs'));
    });
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it('returns the PDF the converter wrote', async () => {
        const pdf = toPdf(['Converted']);

        expect(await convertOfficeToPdf(pdf, 'report.docx')).toEqual(pdf);
    });

    it('reports a failed conversion with what the converter said', async () => {
        await expect(convertOfficeToPdf(Buffer.from('crash'), 'report.docx')).rejects.toThrow(
            'LibreOffice conversion failed: exit code 1: source file could not be loaded',
        );
    });

    it('does not retry a file that converts to nothing', async () => {
        const error = await convertOfficeToPdf(Buffer.from('silent'), 'report.docx').catch((caught: unknown) => caught);

        expect(error).toBeInstanceOf(NonRetryableJobError);
        expect(error).toHaveProperty('message', 'LibreOffice produced no PDF output');
    });

    it('gives up after the time limit and stops the process the converter started', async () => {
        const pidFile = join(dir, 'converter.pid');

        await expect(convertOfficeToPdf(Buffer.from('hang:' + pidFile), 'report.docx', 2_000)).rejects.toThrow(
            'LibreOffice conversion timed out after milliseconds: 2000',
        );

        const pid = Number(readFileSync(pidFile, 'utf8'));

        await waitUntil(() => expect(isRunning(pid)).toBe(false));
    }, 15_000);

    it('says so when the converter is not there', async () => {
        vi.stubEnv('LIBREOFFICE_BIN', join(dir, 'no-such-soffice'));

        await expect(convertOfficeToPdf(Buffer.from('x'), 'report.docx')).rejects.toThrow('LibreOffice could not be started: ');
    });
});

describe.skipIf(!HAS_LIBREOFFICE)('text of Office files converted by LibreOffice', () => {
    it.each(OFFICE_FIXTURES)(
        'reads the words in $name',
        async ({ name, words }) => {
            const text = await extractPdfTextLayer(await convertOfficeToPdf(readOfficeFixture(name), name));

            for (const word of words) expect(text).toContain(word);
        },
        120_000,
    );

    /** The old binary formats and the OpenDocument ones, each made here from a fixture by LibreOffice itself. */
    const OTHER_FORMATS = [
        { from: 'inventory.docx', to: 'doc', word: 'Lighthouse' },
        { from: 'stock.xlsx', to: 'xls', word: 'Marmalade' },
        { from: 'expedition.pptx', to: 'ppt', word: 'Narwhal' },
        { from: 'inventory.docx', to: 'odt', word: 'Lighthouse' },
        { from: 'stock.xlsx', to: 'ods', word: 'Marmalade' },
        { from: 'expedition.pptx', to: 'odp', word: 'Narwhal' },
        { from: 'inventory.docx', to: 'rtf', word: 'Lighthouse' },
    ];

    it.each(OTHER_FORMATS)(
        'reads the words in a .$to file',
        async ({ from, to, word }) => {
            const file = await saveAs(readOfficeFixture(from), from, to);
            const text = await extractPdfTextLayer(await convertOfficeToPdf(file, 'saved.' + to));

            expect(text).toContain(word);
        },
        180_000,
    );
});
