import { spawn, type ChildProcess } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findFreePort } from './test-database';

/**
 * What a test of the real queues needs: a throwaway `redis-server` of its own (a running dev stack has queues of the
 * same names), and an environment the real `config/env` accepts. Await it in a `vi.mock` factory of `config/env`, before
 * importing the original. Without `redis-server` on PATH it throws: a silently skipped suite would let a regression through.
 */

export interface QueueEnv {
    storageRoot: string;
    stop: () => Promise<void>;
}

/** How many ports one start tries: each failure is another process (a copy of the suite) holding the port first. */
const PORT_ATTEMPTS = 10;

class PortInUseError extends Error {}

function waitUntilReady(server: ChildProcess): Promise<void> {
    return new Promise((resolve, reject) => {
        let output = '';

        server.once('error', (error) => reject(new Error('No redis-server for the queue tests: install Redis, or set SKIP_DB_TESTS=1: ' + error.message)));
        // 'close', not 'exit': it comes after the last of the output, which says why it stopped.
        server.once('close', (code) => {
            const inUse = /address already in use/i.test(output);

            reject(
                inUse
                    ? new PortInUseError('The port was taken before the test redis-server bound it')
                    : new Error('The test redis-server stopped while starting: ' + code),
            );
        });
        server.stdout!.on('data', (chunk: Buffer) => {
            output += chunk.toString();

            if (output.includes('Ready to accept connections')) resolve();
        });
    });
}

/**
 * Starts a redis-server on a free port and returns it with the port it got. A port found free is free only until
 * something else binds it, and another copy of the suite starts its own redis at the same moment: when redis reports
 * the port taken it is started again on another one. Anything else that stops it is an error. This retries a server
 * start, never a test.
 */
async function startRedis(dir: string): Promise<{ server: ChildProcess; port: number }> {
    for (let attempt = 1; ; attempt++) {
        const port = await findFreePort();
        const server = spawn('redis-server', ['--port', String(port), '--bind', '127.0.0.1', '--save', '', '--appendonly', 'no', '--dir', dir]);

        try {
            await waitUntilReady(server);

            return { server, port };
        } catch (error) {
            if (!(error instanceof PortInUseError) || attempt === PORT_ATTEMPTS) throw error;
        }
    }
}

function stopServer(server: ChildProcess): Promise<void> {
    return new Promise((resolve) => {
        if (server.exitCode !== null || server.signalCode !== null) return resolve();

        server.once('exit', () => resolve());
        server.kill();
    });
}

export async function startQueueEnv(): Promise<QueueEnv> {
    const dir = mkdtempSync(join(tmpdir(), 'reverie-queue-test-'));

    // `SKIP_DB_TESTS=1` turns the suites that use this off, so there is no server to start. The config still loads.
    const skipped = process.env['SKIP_DB_TESTS'] === '1';
    const started = skipped ? null : await startRedis(dir);
    const server = started?.server ?? null;
    const port = started?.port ?? 1;

    Object.assign(process.env, {
        // No env file: the developer's own settings must not reach the test.
        ENV_FILE: '.env.queue-test',
        NODE_ENV: 'test',
        DATABASE_URL: 'postgres://unused@127.0.0.1:1/unused',
        REDIS_URL: `redis://127.0.0.1:${port}`,
        JWT_SECRET: 's'.repeat(32),
        FILE_URL_SECRET: 'f'.repeat(32),
        STORAGE_PROVIDER: 'local',
        STORAGE_LOCAL_ROOT: dir,
    });

    return {
        storageRoot: dir,
        stop: async () => {
            if (server) await stopServer(server);

            rmSync(dir, { recursive: true, force: true });
        },
    };
}
