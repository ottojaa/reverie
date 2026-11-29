import { writeFile } from 'fs/promises';
import { dirname, join } from 'path';
import type { TranscodeDeps } from '../transcode/service';
import { writeRung } from './mp4-fixtures';

/** An in-memory stand-in for the storage service, with every delete recorded. */
export function createFakeStorage() {
    const files = new Map<string, Buffer>();
    const deleted: string[] = [];

    return {
        files,
        deleted,
        writeFile: async (path: string, buffer: Buffer) => void files.set(path, buffer),
        // Originals are always there; only the renditions are tracked.
        fileExists: async (path: string) => !path.startsWith('transcode/') || files.has(path),
        deleteFile: async (path: string) => {
            deleted.push(path);
            files.delete(path);
        },
        getLocalFilePath: async () => ({ path: '/original/video.mov', cleanup: async () => {} }),
    };
}

export type FakeStorage = ReturnType<typeof createFakeStorage>;

/** An ffmpeg that writes what the real one would (a master, then a playlist, an init segment and two segments per rung), and records its arguments. */
export function createFakeFfmpeg(durationSeconds = 10) {
    const runs: string[][] = [];

    const run: TranscodeDeps['runFfmpeg'] = async (args, onSeconds) => {
        runs.push(args);
        const outDir = dirname(dirname(args.at(-1)!));
        const dirs = args[args.indexOf('-var_stream_map') + 1]!.split(' ').map((entry) => entry.split('name:')[1]!);

        await writeFile(join(outDir, 'master.m3u8'), '#EXTM3U\n');

        for (const dir of dirs) await writeRung(join(outDir, dir));

        for (let seconds = 1; seconds <= durationSeconds; seconds++) onSeconds(seconds);
    };

    return { run, runs };
}
