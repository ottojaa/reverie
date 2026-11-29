import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { AUTO_QUALITY, ORIGINAL_QUALITY, toSetKey, type QualityLevel } from './hls-playback';
import { playOriginal, type SignedVideoUrls } from './original-player';
import { playStream, type StreamPlayer } from './stream-player';
import { useQualityChoice } from './useQualityChoice';

/** What the stream is doing; `failed` hands the video to the original file. */
type Playback = { kind: 'pending' } | { kind: 'hls' } | { kind: 'native'; src: string } | { kind: 'failed' };

interface UseHlsSourceOptions {
    videoRef: RefObject<HTMLVideoElement | null>;
    /** The master playlist URL, or null when the video has no renditions (it then plays the original). */
    hlsUrl: string | null;
    originalUrl: string;
    /** Signs the video's URLs again (a refetch of the document). */
    refreshUrls: () => Promise<SignedVideoUrls | null>;
}

/**
 * What the `<video>` carries as `src`. Undefined while a player owns the element: hls.js attaches its own, and the
 * chosen original is set by hand so that a refetch signing it again does not restart playback.
 */
function toSrc(setKey: string | null, isOriginalChosen: boolean, playback: Playback, originalUrl: string): string | undefined {
    if (!setKey) return originalUrl;

    if (isOriginalChosen) return undefined;

    if (playback.kind === 'failed') return originalUrl;

    return playback.kind === 'native' ? playback.src : undefined;
}

/**
 * Plays a video in `videoRef`: its HLS renditions, or the uploaded file when that is the chosen quality or the
 * renditions fail. Returns the `src` the `<video>` must carry and what the quality menu shows; `hasMenu` is false for
 * a video with no renditions to choose between.
 */
export function useHlsSource({ videoRef, hlsUrl, originalUrl, refreshUrls }: UseHlsSourceOptions) {
    const setKey = toSetKey(hlsUrl);
    const { selected, selectedRef, resumeRef, isOriginalUnplayable, pick, dropOriginal } = useQualityChoice(videoRef);
    const isOriginalChosen = selected === ORIGINAL_QUALITY;
    const [playback, setPlayback] = useState<Playback>({ kind: 'pending' });
    const [levels, setLevels] = useState<QualityLevel[]>([]);
    const [playingLevel, setPlayingLevel] = useState(AUTO_QUALITY);
    const streamRef = useRef<StreamPlayer | null>(null);

    // A refetch signs the URLs again; the effect below must not restart playback for it, so it reads these at start only.
    const latest = useRef({ hlsUrl, originalUrl, refreshUrls });

    latest.current = { hlsUrl, originalUrl, refreshUrls };

    // New renditions: the rungs and the place noted for the old ones no longer apply.
    useEffect(() => {
        setLevels([]);
        resumeRef.current = null;
    }, [setKey, resumeRef]);

    useEffect(() => {
        const video = videoRef.current;
        const start = latest.current;

        setPlayingLevel(AUTO_QUALITY);

        if (!setKey || !start.hlsUrl || !video) return;

        setPlayback({ kind: 'pending' });

        if (isOriginalChosen) {
            return playOriginal({
                video,
                originalUrl: start.originalUrl,
                hlsUrl: start.hlsUrl,
                resume: resumeRef.current,
                refreshUrls: () => latest.current.refreshUrls(),
                onLevels: setLevels,
                onUnplayable: dropOriginal,
            });
        }

        const stream = playStream({
            video,
            url: start.hlsUrl,
            resume: resumeRef.current,
            wantedLevel: () => selectedRef.current,
            refreshUrl: async () => (await latest.current.refreshUrls())?.hlsUrl ?? null,
            onHls: () => setPlayback({ kind: 'hls' }),
            onNative: (src) => setPlayback({ kind: 'native', src }),
            onLevels: setLevels,
            onLevelSwitched: setPlayingLevel,
            onFailed: () => setPlayback({ kind: 'failed' }),
        });

        streamRef.current = stream;

        return () => {
            stream.dispose();
            streamRef.current = null;
        };
    }, [setKey, isOriginalChosen, videoRef, resumeRef, selectedRef, dropOriginal]);

    const selectQuality = useCallback(
        (quality: number) => {
            pick(quality);

            if (quality !== ORIGINAL_QUALITY) streamRef.current?.setLevel(quality);
        },
        [pick],
    );

    const playingLabel = levels.find((level) => level.index === playingLevel)?.label ?? null;
    const src = toSrc(setKey, isOriginalChosen, playback, originalUrl);
    const hasMenu = setKey !== null && (isOriginalChosen || playback.kind !== 'failed');

    return { src, hasMenu, levels, selected, playingLabel, isOriginalUnplayable, selectQuality };
}
