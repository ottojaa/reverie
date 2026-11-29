/**
 * When each track of a fragmented MP4 rendition starts playing, read from its boxes: the init segment's edit lists and
 * the first media segment's decode times (ISO/IEC 14496-12).
 */

export interface TrackStarts {
    /** Seconds from the start of the presentation; undefined when the segment holds none of that track. */
    video?: number | undefined;
    audio?: number | undefined;
}

/** The bodies of every box found by following `path` down from `data`. */
function findBoxes(data: Buffer, ...path: string[]): Buffer[] {
    const [wanted, ...rest] = path;
    const found: Buffer[] = [];
    let offset = 0;

    while (offset + 8 <= data.length) {
        const shortSize = data.readUInt32BE(offset);
        // 1 means a 64-bit size follows the type; 0 means the box runs to the end.
        const header = shortSize === 1 ? 16 : 8;
        const size = shortSize === 1 ? Number(data.readBigUInt64BE(offset + 8)) : shortSize || data.length - offset;

        if (size < header || offset + size > data.length) throw new Error('Malformed MP4 box at byte: ' + offset);

        if (data.toString('latin1', offset + 4, offset + 8) === wanted) found.push(data.subarray(offset + header, offset + size));

        offset += size;
    }

    return rest.length === 0 ? found : found.flatMap((body) => findBoxes(body, ...rest));
}

function findBox(data: Buffer, ...path: string[]): Buffer {
    const box = findBoxes(data, ...path)[0];

    if (!box) throw new Error('Missing MP4 box: ' + path.join('/'));

    return box;
}

/** The 32-bit field after the creation and modification times of an mvhd, tkhd or mdhd: those are 64-bit in version 1. */
function readAfterTimes(body: Buffer): number {
    return body.readUInt32BE(body[0] === 1 ? 20 : 12);
}

/**
 * What a track's edit list does to its timeline: `delay` (movie timescale) is the empty edits before the media starts,
 * and `mediaTime` (media timescale) is the media timestamp shown at that moment.
 */
function readEditList(trak: Buffer): { delay: number; mediaTime: number } {
    const body = findBoxes(trak, 'edts', 'elst')[0];
    let delay = 0;

    if (!body) return { delay, mediaTime: 0 };

    const wide = body[0] === 1;

    for (let index = 0; index < body.readUInt32BE(4); index++) {
        const at = 8 + index * (wide ? 20 : 12);
        const duration = wide ? Number(body.readBigUInt64BE(at)) : body.readUInt32BE(at);
        const mediaTime = wide ? Number(body.readBigInt64BE(at + 8)) : body.readInt32BE(at + 4);

        if (mediaTime !== -1) return { delay, mediaTime };

        delay += duration;
    }

    return { delay, mediaTime: 0 };
}

/** The presentation time of a fragment's first sample on its track's media timeline: decode time plus composition offset. */
function readFirstSampleTime(traf: Buffer): number {
    const tfdt = findBox(traf, 'tfdt');
    const decodeTime = tfdt[0] === 1 ? Number(tfdt.readBigUInt64BE(4)) : tfdt.readUInt32BE(4);
    const trun = findBox(traf, 'trun');
    const flags = trun.readUIntBE(1, 3);

    if (!(flags & 0x800)) return decodeTime;

    // The optional header fields (data offset, first sample flags), then the first sample's duration, size and flags.
    const before = [0x1, 0x4, 0x100, 0x200, 0x400].filter((flag) => flags & flag).length;
    const at = 8 + before * 4;

    return decodeTime + (trun[0] === 1 ? trun.readInt32BE(at) : trun.readUInt32BE(at));
}

/** Where the track with this handler starts, or undefined when the init or the segment has no such track. */
function toTrackStart(init: Buffer, segment: Buffer, handler: 'vide' | 'soun'): number | undefined {
    const trak = findBoxes(init, 'moov', 'trak').find((body) => findBox(body, 'mdia', 'hdlr').toString('latin1', 8, 12) === handler);

    if (!trak) return undefined;

    const id = readAfterTimes(findBox(trak, 'tkhd'));
    const traf = findBoxes(segment, 'moof', 'traf').find((body) => findBox(body, 'tfhd').readUInt32BE(4) === id);

    if (!traf) return undefined;

    const { delay, mediaTime } = readEditList(trak);
    const movieTimescale = readAfterTimes(findBox(init, 'moov', 'mvhd'));
    const mediaTimescale = readAfterTimes(findBox(trak, 'mdia', 'mdhd'));

    return delay / movieTimescale + (readFirstSampleTime(traf) - mediaTime) / mediaTimescale;
}

export function toTrackStarts(init: Buffer, firstSegment: Buffer): TrackStarts {
    return { video: toTrackStart(init, firstSegment, 'vide'), audio: toTrackStart(init, firstSegment, 'soun') };
}
