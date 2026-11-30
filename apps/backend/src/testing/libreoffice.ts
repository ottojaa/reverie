import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** What the tests that run the real LibreOffice share: whether this machine has it, and small Office files to give it. */

function findLibreOffice(): boolean {
    try {
        execFileSync(process.env['LIBREOFFICE_BIN'] ?? 'soffice', ['--version'], { stdio: 'ignore', timeout: 60_000 });

        return true;
    } catch {
        return false;
    }
}

export const HAS_LIBREOFFICE = findLibreOffice();

// A skipped test is only counted in the output, so the reason is said here.
if (!HAS_LIBREOFFICE) console.warn('Skipping the tests that need LibreOffice: put soffice on PATH or set LIBREOFFICE_BIN');

/** The committed fixtures, with words each one holds. */
export const OFFICE_FIXTURES = [
    { name: 'inventory.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', words: ['Lighthouse', 'Päivämäärä'] },
    { name: 'stock.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', words: ['Marmalade', 'Cloudberry', '42'] },
    { name: 'expedition.pptx', mime: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', words: ['Narwhal', 'expedition'] },
];

export function readOfficeFixture(name: string): Buffer {
    return readFileSync(join(__dirname, 'fixtures/office', name));
}
