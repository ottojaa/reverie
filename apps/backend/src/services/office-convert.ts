import { spawn } from 'child_process';
import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { extname, join } from 'path';
import { NonRetryableJobError } from '../jobs/job.types';

const OFFICE_CONVERT_TIMEOUT_MS = 90_000;

/**
 * Runs LibreOffice, capturing stderr and enforcing a hard timeout. Past it the whole process group is killed: `soffice`
 * is a launcher, and killing it alone leaves the converter it started running.
 */
function runSoffice(args: string[], timeoutMs: number): Promise<void> {
    // Overridable for local dev (macOS cask installs it off-PATH at
    // /Applications/LibreOffice.app/Contents/MacOS/soffice). In the container it's `soffice`.
    const binary = process.env.LIBREOFFICE_BIN ?? 'soffice';

    return new Promise((resolve, reject) => {
        const child = spawn(binary, args, { stdio: ['ignore', 'ignore', 'pipe'], detached: true });
        const stderrChunks: Buffer[] = [];

        child.stderr?.on('data', (chunk: Buffer) => stderrChunks.push(chunk));

        const timer = setTimeout(() => {
            // A negative pid signals the group; it throws when the group is already gone.
            try {
                if (child.pid) process.kill(-child.pid, 'SIGKILL');
            } catch {
                // Nothing left to kill.
            }

            reject(new Error('LibreOffice conversion timed out after milliseconds: ' + timeoutMs));
        }, timeoutMs);

        child.on('error', (error) => {
            clearTimeout(timer);
            reject(new Error('LibreOffice could not be started: ' + error.message));
        });

        child.on('close', (code) => {
            clearTimeout(timer);

            if (code === 0) resolve();
            else reject(new Error('LibreOffice conversion failed: exit code ' + code + ': ' + Buffer.concat(stderrChunks).toString('utf8').slice(-500)));
        });
    });
}

/**
 * Convert an office document (docx/xlsx/pptx/odt/rtf/…) to PDF with headless LibreOffice
 * so it can flow through the PDF handling: a thumbnail of its first page, and its text.
 */
export async function convertOfficeToPdf(fileBuffer: Buffer, filename: string, timeoutMs = OFFICE_CONVERT_TIMEOUT_MS): Promise<Buffer> {
    const ext = extname(filename) || '.bin';
    const workDir = await mkdtemp(join(tmpdir(), 'reverie-office-'));
    // soffice serialises on a shared profile lock — give each conversion its own
    // UserInstallation so concurrent jobs don't block or corrupt one another.
    const profileDir = await mkdtemp(join(tmpdir(), 'reverie-lo-profile-'));
    const inputPath = join(workDir, `input${ext}`);

    try {
        await writeFile(inputPath, fileBuffer);

        await runSoffice(
            ['--headless', '--norestore', '--nolockcheck', `-env:UserInstallation=file://${profileDir}`, '--convert-to', 'pdf', '--outdir', workDir, inputPath],
            timeoutMs,
        );

        // soffice writes `<inputBasename>.pdf` (extension swapped) into outdir, and exits 0 even when it wrote nothing.
        const pdfBuffer = await readFile(join(workDir, 'input.pdf')).catch(() => {
            throw new NonRetryableJobError('LibreOffice produced no PDF output');
        });

        if (pdfBuffer.length === 0) {
            throw new NonRetryableJobError('LibreOffice produced an empty PDF');
        }

        return pdfBuffer;
    } finally {
        await rm(workDir, { recursive: true, force: true }).catch(() => {});
        await rm(profileDir, { recursive: true, force: true }).catch(() => {});
    }
}
