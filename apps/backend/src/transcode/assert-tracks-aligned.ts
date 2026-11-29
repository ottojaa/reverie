import { readFile } from 'fs/promises';
import { join } from 'path';
import { SEGMENT_SECONDS, toRungDir } from './ffmpeg-command';
import type { Rung } from './ladder';
import { toTrackStarts, type TrackStarts } from './track-starts';

/** How much the encode may add to the gap between picture and sound. A broken encoder or muxer misses by far more. */
const MAX_ADDED_GAP_SECONDS = 1;

/** A source's sound this much later than its picture need not appear in the first segment. */
const LATE_SOUND_SECONDS = SEGMENT_SECONDS - MAX_ADDED_GAP_SECONDS;

async function loadTrackStarts(rungDir: string): Promise<TrackStarts> {
    const playlist = await readFile(join(rungDir, 'index.m3u8'), 'utf8');
    const init = /#EXT-X-MAP:URI="([^"]+)"/.exec(playlist)?.[1];
    const firstSegment = /^[^#\r\n].*$/m.exec(playlist)?.[0];

    if (!init || !firstSegment) throw new Error('Transcoded playlist lists no init or segment: ' + rungDir);

    return toTrackStarts(await readFile(join(rungDir, init)), await readFile(join(rungDir, firstSegment)));
}

/** How long after its picture the source's sound starts (negative: before it); 0 when either start is unknown. */
function toSoundLag({ video, audio }: TrackStarts): number {
    return video === undefined || audio === undefined ? 0 : audio - video;
}

/**
 * The output may keep the source's gap between picture and sound, or close it, but not widen or reverse it beyond the
 * tolerance. With no sound to compare (a silent video, or sound that comes after the first segment), the picture is
 * measured against the start of the presentation.
 */
function assertAligned(rung: string, { video, audio }: TrackStarts, hasAudio: boolean, sourceLag: number): void {
    if (video === undefined) throw new Error('Transcoded first segment has no video: ' + rung);

    if (hasAudio && audio === undefined && sourceLag < LATE_SOUND_SECONDS) throw new Error('Transcoded first segment has no audio: ' + rung);

    const compared = hasAudio && audio !== undefined;
    const gap = (compared ? audio : 0) - video;
    const allowed = compared ? sourceLag : 0;

    if (gap >= Math.min(0, allowed) - MAX_ADDED_GAP_SECONDS && gap <= Math.max(0, allowed) + MAX_ADDED_GAP_SECONDS) return;

    const sound = compared ? `audio at ${audio.toFixed(3)} s` : 'no audio';

    throw new Error(`Transcoded tracks do not start together: ${rung}, video at ${video.toFixed(3)} s, ${sound}`);
}

/**
 * Throws unless every rung's first segment holds its picture and sound starting as close together as the source's do:
 * players cannot play a set that does not. The error is a plain one, so the job is retried.
 */
export async function assertTracksAligned(outDir: string, rungs: Rung[], hasAudio: boolean, source: TrackStarts): Promise<void> {
    for (const rung of rungs) {
        const dir = toRungDir(rung);

        assertAligned(dir, await loadTrackStarts(join(outDir, dir)), hasAudio, toSoundLag(source));
    }
}
