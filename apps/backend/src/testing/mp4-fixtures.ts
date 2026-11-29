import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';

/** The boxes of a fragmented MP4 rendition that say when its tracks start, with the shapes ffmpeg's HLS muxer writes. */

export interface FixtureEdit {
    /** In the movie's timescale. */
    duration: number;
    /** In the track's timescale; -1 is an empty edit. */
    mediaTime: number;
}

export interface FixtureTrack {
    handler: 'vide' | 'soun';
    timescale: number;
    /** Left out, the track has no edit list. */
    edits?: FixtureEdit[];
    /** The first fragment's base decode time; left out, the first segment holds none of this track. */
    decodeTime?: number | undefined;
    /** The first sample's composition offset; left out, the fragment writes none. */
    compositionOffset?: number;
}

/** ffmpeg's movie timescale. */
const MOVIE_TIMESCALE = 1000;

/** Video and sound as a good encode has them: a B-frame delay edited away on the video, and each a few ms after zero. */
export const VIDEO_TRACK: FixtureTrack = {
    handler: 'vide',
    timescale: 30000,
    edits: [
        { duration: 66, mediaTime: -1 },
        { duration: 0, mediaTime: 2002 },
    ],
    decodeTime: 0,
    compositionOffset: 2002,
};

export const AUDIO_TRACK: FixtureTrack = {
    handler: 'soun',
    timescale: 44100,
    edits: [
        { duration: 43, mediaTime: -1 },
        { duration: 0, mediaTime: 0 },
    ],
    decodeTime: 0,
};

function uint32s(...values: number[]): Buffer {
    const buffer = Buffer.alloc(values.length * 4);

    values.forEach((value, index) => buffer.writeUInt32BE(value >>> 0, index * 4));

    return buffer;
}

function box(type: string, ...contents: Buffer[]): Buffer {
    const body = Buffer.concat(contents);

    return Buffer.concat([uint32s(body.length + 8), Buffer.from(type, 'latin1'), body]);
}

function toTrak(track: FixtureTrack, id: number): Buffer {
    const edits = track.edits?.flatMap(({ duration, mediaTime }) => [duration, mediaTime, 0x00010000]);
    const elst = edits ? [box('edts', box('elst', uint32s(0, edits.length / 3, ...edits)))] : [];
    const hdlr = box('hdlr', uint32s(0, 0), Buffer.from(track.handler, 'latin1'), uint32s(0, 0, 0));

    return box('trak', box('tkhd', uint32s(3, 0, 0, id, 0)), ...elst, box('mdia', box('mdhd', uint32s(0, 0, 0, track.timescale, 0)), hdlr));
}

export function toInitSegment(tracks: FixtureTrack[]): Buffer {
    const traks = tracks.map((track, index) => toTrak(track, index + 1));

    return Buffer.concat([box('ftyp', Buffer.from('iso5', 'latin1')), box('moov', box('mvhd', uint32s(0, 0, 0, MOVIE_TIMESCALE, 0)), ...traks)]);
}

/** One `moof` per track that has samples, as a segment with several fragments is laid out. */
export function toMediaSegment(tracks: FixtureTrack[]): Buffer {
    const fragments = tracks.flatMap((track, index) => {
        if (track.decodeTime === undefined) return [];

        const offset = track.compositionOffset;
        // Data offset, then per sample a duration and a size, and a composition offset when there is one.
        const flags = offset === undefined ? 0x301 : 0xb01;
        const sample = offset === undefined ? [1001, 100] : [1001, 100, offset];
        const trun = box('trun', uint32s(flags, 1, 0, ...sample));
        const tfdt = box('tfdt', uint32s(0x01000000, 0, track.decodeTime));

        return [box('moof', box('traf', box('tfhd', uint32s(0x020000, index + 1)), tfdt, trun))];
    });

    return Buffer.concat([box('styp', Buffer.from('msdh', 'latin1')), ...fragments]);
}

/** Writes one rung's folder: its playlist, init segment and two media segments. */
export async function writeRung(dir: string, tracks: FixtureTrack[] = [VIDEO_TRACK, AUDIO_TRACK]): Promise<void> {
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'index.m3u8'), '#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:4.0,\nseg_00000.m4s\n#EXTINF:4.0,\nseg_00001.m4s\n#EXT-X-ENDLIST\n');
    await writeFile(join(dir, 'init.mp4'), toInitSegment(tracks));

    for (const name of ['seg_00000.m4s', 'seg_00001.m4s']) await writeFile(join(dir, name), toMediaSegment(tracks));
}
