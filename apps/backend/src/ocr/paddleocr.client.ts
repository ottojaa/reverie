/**
 * PaddleOCR Client
 *
 * Manages a persistent PaddleOCR Python child process.
 * Models are loaded once on first use; subsequent calls reuse the warm process.
 * Communicates via newline-delimited JSON over stdin/stdout. The process takes one request at a time, for every
 * processing lane; each answer carries its request's id.
 */

import type { ProcessingLane } from '@reverie/shared';
import { type ChildProcess, execFileSync, spawn } from 'child_process';
import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { createInterface, type Interface as ReadlineInterface } from 'readline';
import { env } from '../config/env.js';
import { toPredictSettings } from './lane-settings.js';
import type { OcrOutput } from './types';

/** Python executable */
const PYTHON_BIN = env.PYTHON_PATH;

/** Path to the Python OCR runner script */
const OCR_RUNNER_PATH = join(process.cwd(), 'apps/backend/ocr_service/ocr_runner.py');

/** How long to wait for the process to become ready (model loading) */
const STARTUP_TIMEOUT_MS = 120_000;

/** How long to wait for a single OCR request */
const REQUEST_TIMEOUT_MS = 60_000;

// ── Persistent process state ────────────────────────────────────

let childProcess: ChildProcess | null = null;
let readline: ReadlineInterface | null = null;
let ready = false;
let startingUp: Promise<void> | null = null;
let sharedTempDirPromise: Promise<string> | null = null;

/** The startup wait's id. The runner's lines about its own start carry none. */
const STARTUP_ID = 0;

let lastRequestId = STARTUP_ID;

/** Pending response handlers by request id */
const pendingResponses = new Map<
    number,
    {
        resolve: (value: PaddleOcrResponse) => void;
        reject: (error: Error) => void;
        timer: ReturnType<typeof setTimeout>;
    }
>();

type PaddleOcrResponse = { id?: number } & ({ ready: true } | { pong: true } | { error: string } | PaddleOcrResult);

/** Shape of a successful OCR result from ocr_runner.py */
interface PaddleOcrResult {
    text: string;
    confidence: number;
    blocks: Array<{
        text: string;
        confidence: number;
        bbox: number[][];
    }>;
    engine?: string;
}

// ── Process lifecycle ───────────────────────────────────────────

/**
 * Kill any orphaned ocr_runner.py processes from previous runs.
 * When the Node process is killed abruptly (e.g. dev restart), the Python child
 * can be orphaned and keep consuming RAM. Clean them up before spawning a new one.
 */
function killOrphanedOcrProcesses(): void {
    try {
        // Escape for pkill -f regex; use array form to avoid shell escaping
        const pattern = OCR_RUNNER_PATH.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        execFileSync('pkill', ['-9', '-f', pattern], { stdio: 'ignore', encoding: 'utf8' });
    } catch {
        // pkill exits 1 when no process matches — ignore
    }
}

function spawnProcess(): void {
    killOrphanedOcrProcesses();

    childProcess = spawn(PYTHON_BIN, [OCR_RUNNER_PATH], {
        stdio: ['pipe', 'pipe', 'pipe'],
        env: {
            ...process.env,
            PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK: 'True',
            // A stalled model download must error (paddlex retries/fails fast)
            // instead of hanging the runner past STARTUP_TIMEOUT_MS.
            HF_HUB_DOWNLOAD_TIMEOUT: '30',
            // Device must be set before the PaddleOCR constructor runs, so pass it
            // via the child env (not the post-load JSON handshake).
            OCR_DEVICE: env.OCR_DEVICE,
        },
    });

    readline = createInterface({ input: childProcess.stdout! });

    // Every line from stdout is a JSON response
    readline.on('line', (line: string) => {
        let parsed: PaddleOcrResponse;

        try {
            parsed = JSON.parse(line) as PaddleOcrResponse;
        } catch {
            console.error('[PaddleOCR] Unparseable stdout line:', line);

            return;
        }

        resolvePending(parsed);
    });

    // Log stderr but don't kill the process — PaddleOCR is noisy
    childProcess.stderr?.on('data', (chunk: Buffer) => {
        const msg = chunk.toString().trim();

        if (msg) {
            console.error('[PaddleOCR stderr]', msg);
        }
    });

    const child = childProcess;

    child.on('exit', (code, signal) => {
        console.error(`[PaddleOCR] Process exited (code=${code}, signal=${signal})`);

        // A runner that was killed after a failed startup exits late, after the next request has started another one.
        // Its exit must not reset the state of that one or reject its requests.
        if (childProcess !== child) return;

        cleanup();

        // Reject all pending requests
        for (const pending of pendingResponses.values()) {
            clearTimeout(pending.timer);
            pending.reject(new Error(`PaddleOCR process exited unexpectedly (code=${code})`));
        }

        pendingResponses.clear();
    });
}

/** Hands a response to the request it answers. A request that timed out no longer waits, so its late answer is dropped. */
function resolvePending(response: PaddleOcrResponse): void {
    const id = response.id ?? STARTUP_ID;
    const pending = pendingResponses.get(id);

    if (!pending) {
        console.error('[PaddleOCR] Dropped a response nothing is waiting for, request id: ' + id);

        return;
    }

    pendingResponses.delete(id);
    clearTimeout(pending.timer);
    pending.resolve(response);
}

function cleanup(): void {
    readline?.close();
    readline = null;
    childProcess = null;
    ready = false;
    startingUp = null;
}

async function getSharedTempDir(): Promise<string> {
    if (!sharedTempDirPromise) {
        sharedTempDirPromise = mkdtemp(join(tmpdir(), 'reverie-ocr-'));
    }

    return sharedTempDirPromise;
}

/**
 * Ensure the persistent process is running and models are loaded.
 * Safe to call multiple times — concurrent callers share the same startup promise.
 */
async function ensureReady(): Promise<void> {
    if (ready && childProcess && !childProcess.killed) return;

    if (startingUp) return startingUp;

    startingUp = (async () => {
        spawnProcess();

        try {
            // Wait for the {"ready": true} message
            const response = await sendRaw(STARTUP_TIMEOUT_MS);

            if ('error' in response) {
                throw new Error(`PaddleOCR startup failed: ${response.error}`);
            }

            if (!('ready' in response)) {
                throw new Error(`Unexpected startup response: ${JSON.stringify(response)}`);
            }

            ready = true;
        } catch (error) {
            // A failed startup must not poison future requests: kill the (possibly
            // hung) child and reset state so the next request respawns fresh.
            childProcess?.kill('SIGKILL');
            cleanup();
            throw error;
        }
    })();

    return startingUp;
}

/**
 * Send a request and wait for its response. Without a request, wait for the startup response.
 */
function sendRaw(timeoutMs: number, request?: Record<string, unknown>): Promise<PaddleOcrResponse> {
    const id = request ? ++lastRequestId : STARTUP_ID;

    return new Promise<PaddleOcrResponse>((resolve, reject) => {
        const timer = setTimeout(() => {
            pendingResponses.delete(id);
            reject(new Error(`PaddleOCR request timed out after ${timeoutMs}ms`));
        }, timeoutMs);

        pendingResponses.set(id, { resolve, reject, timer });

        if (request) {
            childProcess!.stdin!.write(JSON.stringify({ ...request, id }) + '\n');
        }
    });
}

/**
 * Send a JSON request and wait for the response.
 */
async function sendRequest(request: Record<string, unknown>): Promise<PaddleOcrResponse> {
    await ensureReady();

    return sendRaw(REQUEST_TIMEOUT_MS, request);
}

// ── Public API ──────────────────────────────────────────────────

/**
 * Eagerly start the PaddleOCR process and load models.
 * Call at app startup so the first OCR request doesn't pay the cold-start cost.
 */
export async function startPaddleOcr(): Promise<void> {
    await ensureReady();
    console.log('[PaddleOCR] Process started and models loaded');
}

/**
 * Recognize text from a file path (image or PDF).
 * Caller is responsible for the file existing; used when file is already on disk (e.g. temp PDF).
 */
export async function recognizeFromFilePath(filePath: string, lane: ProcessingLane = 'normal'): Promise<OcrOutput> {
    const settings = toPredictSettings(lane);
    const response = await sendRequest({ image_path: filePath, ...(settings && { settings }) });

    if ('error' in response) {
        throw new Error(`PaddleOCR error: ${response.error}`);
    }

    const result = response as PaddleOcrResult;

    return {
        text: result.text ?? '',
        confidence: result.confidence ?? 0,
        engine: result.engine ?? 'paddleocr/PP-OCRv3',
    };
}

/**
 * Recognize text in an image buffer using PaddleOCR
 */
export async function recognizeText(imageBuffer: Buffer, lane: ProcessingLane = 'normal'): Promise<OcrOutput> {
    const tempDir = await getSharedTempDir();
    const tempImagePath = join(tempDir, `input-${Date.now()}-${Math.random().toString(36).slice(2)}.png`);
    await writeFile(tempImagePath, imageBuffer);

    try {
        return await recognizeFromFilePath(tempImagePath, lane);
    } finally {
        await rm(tempImagePath, { force: true }).catch(() => {
            /* ignore cleanup errors */
        });
    }
}

/**
 * Check if PaddleOCR is available (Python + paddleocr installed)
 */
export async function isPaddleOcrAvailable(): Promise<boolean> {
    try {
        await ensureReady();
        const response = await sendRequest({ ping: true });

        return 'pong' in response;
    } catch {
        return false;
    }
}

/**
 * Gracefully shut down the persistent Python process.
 * Call this on server shutdown.
 */
export async function shutdownPaddleOcr(): Promise<void> {
    if (!childProcess || childProcess.killed) return;

    childProcess.stdin?.end();
    childProcess.kill('SIGTERM');

    // Give it a moment to exit gracefully
    await new Promise<void>((resolve) => {
        const timer = setTimeout(() => {
            childProcess?.kill('SIGKILL');
            resolve();
        }, 5_000);

        childProcess?.on('exit', () => {
            clearTimeout(timer);
            resolve();
        });
    });

    cleanup();

    if (sharedTempDirPromise) {
        const tempDir = await sharedTempDirPromise.catch(() => null);
        sharedTempDirPromise = null;

        if (tempDir) {
            await rm(tempDir, { recursive: true, force: true }).catch(() => {
                /* ignore cleanup errors */
            });
        }
    }
}

process.on('SIGINT', shutdownPaddleOcr);
process.on('SIGTERM', shutdownPaddleOcr);
process.on('SIGQUIT', shutdownPaddleOcr);
// exit is synchronous — async shutdown won't complete; force kill immediately
process.on('exit', () => {
    if (childProcess && !childProcess.killed) {
        childProcess.kill('SIGKILL');
    }
});
