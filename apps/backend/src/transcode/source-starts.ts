import { execFile } from 'child_process';
import { promisify } from 'util';
import { createWorkerLogger } from '../workers/worker.utils';
import type { TrackStarts } from './track-starts';

const logger = createWorkerLogger('Transcode');

/** Counted from a stream's own first packet, so it is reached however late the stream starts. It has to outlast the lead-in a cut file hides. */
const READ_SECONDS = 30;

/**
 * The earliest time a player shows, from `pts_time,flags` lines. Packets flagged D come before an edit list's start and are
 * decoded but never shown.
 */
export function toFirstShownTime(packets: string): number | undefined {
    const times = packets
        .split('\n')
        .map((line) => line.split(','))
        .filter(([time, flags]) => time && flags && !flags.includes('D'))
        .map(([time]) => Number(time))
        .filter(Number.isFinite);

    return times.length === 0 ? undefined : Math.min(...times);
}

/** Packets, not the stream's `start_time`: a Matroska file can report 0 there for sound that starts seconds in. */
async function probeStreamStart(path: string, stream: 'v:0' | 'a:0'): Promise<number | undefined> {
    const args = ['-v', 'error', '-select_streams', stream, '-read_intervals', `%+${READ_SECONDS}`];
    const output = ['-show_entries', 'packet=pts_time,flags', '-of', 'csv=p=0', '-i', path];

    try {
        const { stdout } = await promisify(execFile)('ffprobe', [...args, ...output], { timeout: 60_000, maxBuffer: 4 * 1024 * 1024 });

        return toFirstShownTime(stdout);
    } catch (error) {
        // Unknown starts make the alignment check compare the output with itself only, which is its strict form.
        logger.warn('Failed to probe the source start times', { path, stream, error: String(error) });

        return undefined;
    }
}

/** When the source's own picture and sound start, in seconds on the file's clock. */
export async function probeSourceStarts(path: string): Promise<TrackStarts> {
    return { video: await probeStreamStart(path, 'v:0'), audio: await probeStreamStart(path, 'a:0') };
}
