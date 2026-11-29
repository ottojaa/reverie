import { readFile } from 'fs/promises';
import { join } from 'path';
import { toRungDir } from './ffmpeg-command';
import type { Rung } from './ladder';
import { toTrackStarts, type TrackStarts } from './track-starts';

/**
 * How far apart a rung's picture and sound may start. Wide on purpose: some sources' audio really does start a few
 * tenths of a second late. A broken encoder or muxer misses by far more.
 */
const MAX_START_GAP_SECONDS = 1;

async function loadTrackStarts(rungDir: string): Promise<TrackStarts> {
    const playlist = await readFile(join(rungDir, 'index.m3u8'), 'utf8');
    const init = /#EXT-X-MAP:URI="([^"]+)"/.exec(playlist)?.[1];
    const firstSegment = /^[^#\r\n].*$/m.exec(playlist)?.[0];

    if (!init || !firstSegment) throw new Error('Transcoded playlist lists no init or segment: ' + rungDir);

    return toTrackStarts(await readFile(join(rungDir, init)), await readFile(join(rungDir, firstSegment)));
}

/** A silent video has no sound to compare with, so its picture is measured against the start of the presentation. */
function assertAligned(rung: string, { video, audio }: TrackStarts, hasAudio: boolean): void {
    if (video === undefined) throw new Error('Transcoded first segment has no video: ' + rung);

    if (hasAudio && audio === undefined) throw new Error('Transcoded first segment has no audio: ' + rung);

    const soundStart = hasAudio ? audio! : 0;

    if (Math.abs(video - soundStart) <= MAX_START_GAP_SECONDS) return;

    const sound = hasAudio ? `audio at ${soundStart.toFixed(3)} s` : 'no audio';

    throw new Error(`Transcoded tracks do not start together: ${rung}, video at ${video.toFixed(3)} s, ${sound}`);
}

/**
 * Throws unless every rung's first segment holds its picture (and its sound, when the source has any) starting together:
 * players cannot play a set that does not. The error is a plain one, so the job is retried.
 */
export async function assertTracksAligned(outDir: string, rungs: Rung[], hasAudio: boolean): Promise<void> {
    for (const rung of rungs) {
        const dir = toRungDir(rung);

        assertAligned(dir, await loadTrackStarts(join(outDir, dir)), hasAudio);
    }
}
