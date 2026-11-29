import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AUDIO_TRACK, toInitSegment, toMediaSegment, VIDEO_TRACK, writeRung, type FixtureTrack } from '../testing/mp4-fixtures';
import { assertTracksAligned } from './assert-tracks-aligned';
import type { Rung } from './ladder';
import { toTrackStarts, type TrackStarts } from './track-starts';

/** The picture as ffmpeg 5.1 h264_nvenc left it: a 100.2 s empty edit ahead of it. */
const SHIFTED_VIDEO: FixtureTrack = {
    ...VIDEO_TRACK,
    edits: [
        { duration: 100_156, mediaTime: -1 },
        { duration: 0, mediaTime: 0 },
    ],
    compositionOffset: 0,
};

/** Sound that starts `seconds` into the presentation, written as an empty edit. */
function lateAudio(seconds: number): FixtureTrack {
    return {
        ...AUDIO_TRACK,
        edits: [
            { duration: Math.round(seconds * 1000), mediaTime: -1 },
            { duration: 0, mediaTime: 0 },
        ],
    };
}

/** A picture that starts `seconds` into the presentation. */
function lateVideo(seconds: number): FixtureTrack {
    return {
        ...VIDEO_TRACK,
        edits: [
            { duration: Math.round(seconds * 1000), mediaTime: -1 },
            { duration: 0, mediaTime: 2002 },
        ],
    };
}

const NO_SOUND_YET: FixtureTrack = { ...AUDIO_TRACK, decodeTime: undefined };

const startsOf = (tracks: FixtureTrack[]) => toTrackStarts(toInitSegment(tracks), toMediaSegment(tracks));

describe('toTrackStarts', () => {
    it('edits a B-frame delay away, leaving the empty edits', () => {
        const { video, audio } = startsOf([VIDEO_TRACK, AUDIO_TRACK]);

        expect(video).toBeCloseTo(0.066, 3);
        expect(audio).toBeCloseTo(0.043, 3);
    });

    it('tells the tracks apart by their handler, not their order', () => {
        const { video, audio } = startsOf([lateAudio(0.7), VIDEO_TRACK]);

        expect(video).toBeCloseTo(0.066, 3);
        expect(audio).toBeCloseTo(0.7, 3);
    });

    it('adds the decode time and the composition offset, and works without an edit list', () => {
        const { video } = startsOf([{ handler: 'vide', timescale: 1000, decodeTime: 2000, compositionOffset: 500 }]);

        expect(video).toBeCloseTo(2.5, 3);
    });

    it('reports a track the first segment holds nothing of as undefined', () => {
        expect(startsOf([VIDEO_TRACK, { ...AUDIO_TRACK, decodeTime: undefined }]).audio).toBeUndefined();
    });
});

describe('assertTracksAligned', () => {
    // Only a rung's name matters here: it names its folder.
    const RUNGS = [1080, 720].map((name): Rung => ({ name, width: 0, height: 0, bitrate: 0, maxrate: 0, bufsize: 0 }));
    let outDir: string;

    beforeEach(async () => {
        outDir = await mkdtemp(join(tmpdir(), 'reverie-aligned-'));
    });
    afterEach(async () => {
        await rm(outDir, { recursive: true, force: true });
    });

    /** Writes a good 1080p rung and a 720p one holding `tracks`, then checks both against the source's starts. */
    async function check(tracks: FixtureTrack[], source: TrackStarts = { video: 0, audio: 0 }, hasAudio = true): Promise<void> {
        // The good rung keeps the source's own late sound, so that only the 720p one can be at fault.
        const sound = (source.audio ?? 0) - (source.video ?? 0) > 1 ? lateAudio(source.audio! - source.video!) : AUDIO_TRACK;

        await writeRung(join(outDir, 'v1080'), hasAudio ? [VIDEO_TRACK, sound] : [VIDEO_TRACK]);
        await writeRung(join(outDir, 'v720'), tracks);

        return assertTracksAligned(outDir, RUNGS, hasAudio, source);
    }

    it('accepts a normal B-frame delay', async () => {
        await expect(check([VIDEO_TRACK, AUDIO_TRACK])).resolves.toBeUndefined();
    });

    it('accepts sound that starts a little late, as some sources do', async () => {
        await expect(check([VIDEO_TRACK, lateAudio(0.75)])).resolves.toBeUndefined();
    });

    it('refuses a picture 100.2 s late with no sound in the first segment', async () => {
        await expect(check([SHIFTED_VIDEO, { ...AUDIO_TRACK, decodeTime: undefined }])).rejects.toThrow('Transcoded first segment has no audio: v720');
    });

    it('refuses a picture 100.2 s after the sound', async () => {
        await expect(check([SHIFTED_VIDEO, AUDIO_TRACK])).rejects.toThrow(
            'Transcoded tracks do not start together: v720, video at 100.156 s, audio at 0.043 s',
        );
    });

    it('refuses sound more than a second after the picture', async () => {
        await expect(check([VIDEO_TRACK, lateAudio(2.5)])).rejects.toThrow('Transcoded tracks do not start together: v720');
    });

    it.each([
        { name: 'sound that is 2.5 s late in the source too', source: { video: 0, audio: 2.476 }, tracks: [VIDEO_TRACK, lateAudio(2.452)] },
        { name: 'the same on a source clock that starts at 50 s', source: { video: 50, audio: 52.5 }, tracks: [VIDEO_TRACK, lateAudio(2.45)] },
        { name: 'sound 6 s late in the source, absent from the first segment', source: { video: 0, audio: 5.977 }, tracks: [VIDEO_TRACK, NO_SOUND_YET] },
        { name: 'a late source picture the encode padded back to the start', source: { video: 5, audio: -0.023 }, tracks: [VIDEO_TRACK, AUDIO_TRACK] },
    ])('accepts $name', async ({ source, tracks }) => {
        await expect(check(tracks, source)).resolves.toBeUndefined();
    });

    it.each([
        { name: 'a gap wider than the source has', source: { video: 0, audio: 1.5 }, tracks: [VIDEO_TRACK, lateAudio(3)] },
        { name: 'a late picture where the source has late sound', source: { video: 0, audio: 2.5 }, tracks: [lateVideo(2.5), AUDIO_TRACK] },
        { name: 'late sound when the source starts are unknown', source: {}, tracks: [VIDEO_TRACK, lateAudio(2.5)] },
        { name: 'a picture 100.2 s late on a late-sound source', source: { video: 0, audio: 2.5 }, tracks: [SHIFTED_VIDEO, lateAudio(2.5)] },
        { name: 'a picture 100.2 s late before sound that comes later', source: { video: 0, audio: 6 }, tracks: [SHIFTED_VIDEO, NO_SOUND_YET] },
    ])('refuses $name', async ({ source, tracks }) => {
        await expect(check(tracks, source)).rejects.toThrow('Transcoded tracks do not start together: v720');
    });

    it('refuses missing sound that the source has in its first segment', async () => {
        await expect(check([VIDEO_TRACK, NO_SOUND_YET], { video: 0, audio: 1.5 })).rejects.toThrow('Transcoded first segment has no audio: v720');
    });

    it('refuses a first segment without a picture', async () => {
        await expect(check([{ ...VIDEO_TRACK, decodeTime: undefined }, AUDIO_TRACK])).rejects.toThrow('Transcoded first segment has no video: v720');
    });

    it('measures a silent video against the start of the presentation', async () => {
        await expect(check([VIDEO_TRACK], {}, false)).resolves.toBeUndefined();
        await expect(check([SHIFTED_VIDEO], {}, false)).rejects.toThrow('Transcoded tracks do not start together: v720');
    });

    it('refuses a playlist that lists nothing', async () => {
        await writeRung(join(outDir, 'v1080'));
        await writeFile(join(outDir, 'v1080', 'index.m3u8'), '#EXTM3U\n');

        await expect(assertTracksAligned(outDir, RUNGS, true, {})).rejects.toThrow('Transcoded playlist lists no init or segment: ');
    });
});
