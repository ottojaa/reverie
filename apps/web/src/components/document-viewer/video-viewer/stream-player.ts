import type Hls from 'hls.js';
import { isTokenRefusal, toQualityLevels, type QualityLevel } from './hls-playback';
import { applyResume, type Resume } from './video-resume';

const NATIVE_HLS_TYPE = 'application/vnd.apple.mpegurl';

/** Sign-again attempts in a row before the stream is given up on (reset once a segment plays). */
const MAX_TOKEN_REFRESHES = 2;

interface StreamOptions {
    video: HTMLVideoElement;
    url: string;
    resume: Resume | null;
    /** The rung to pin when a player starts; negative leaves the choice to hls.js. */
    wantedLevel: () => number;
    /** Signs the set again; null when it cannot. */
    refreshUrl: () => Promise<string | null>;
    onHls: () => void;
    onNative: (url: string) => void;
    onLevels: (levels: QualityLevel[]) => void;
    onLevelSwitched: (index: number) => void;
    onFailed: () => void;
}

export interface StreamPlayer {
    setLevel: (index: number) => void;
    dispose: () => void;
}

interface PlayerEvents extends Pick<StreamOptions, 'onLevels' | 'onLevelSwitched'> {
    onTokenRefused: () => void;
    onSegmentPlayed: () => void;
    onFatal: () => void;
}

function openPlayer(HlsClass: typeof Hls, video: HTMLVideoElement, url: string, wanted: number, resume: Resume | null, events: PlayerEvents): Hls {
    const hls = new HlsClass({ startPosition: resume?.at ?? -1 });

    hls.on(HlsClass.Events.MANIFEST_PARSED, (_event, data) => {
        events.onLevels(toQualityLevels(data.levels));

        if (wanted >= 0 && wanted < data.levels.length) hls.currentLevel = wanted;

        if (resume?.playing) void video.play().catch(() => undefined);
    });
    hls.on(HlsClass.Events.LEVEL_SWITCHED, (_event, data) => events.onLevelSwitched(data.level));
    hls.on(HlsClass.Events.FRAG_BUFFERED, events.onSegmentPlayed);
    hls.on(HlsClass.Events.ERROR, (_event, data) => {
        if (isTokenRefusal(data.response?.code)) return events.onTokenRefused();

        if (data.fatal) events.onFatal();
    });
    hls.loadSource(url);
    hls.attachMedia(video);

    return hls;
}

/**
 * Plays the HLS renditions in the `<video>`: hls.js where the browser has Media Source Extensions, the browser's own
 * HLS where it has only that. `onFailed` when neither can.
 */
export function playStream(options: StreamOptions): StreamPlayer {
    const { video } = options;
    const resumeNative = () => applyResume(video, options.resume);
    let hls: Hls | null = null;
    let disposed = false;
    let refreshes = 0;
    let refreshing = false;

    const destroy = () => {
        hls?.destroy();
        hls = null;
    };

    const fail = () => {
        destroy();
        options.onFailed();
    };

    const start = (HlsClass: typeof Hls, url: string, resume: Resume | null) => {
        hls = openPlayer(HlsClass, video, url, options.wantedLevel(), resume, {
            onLevels: options.onLevels,
            onLevelSwitched: options.onLevelSwitched,
            onSegmentPlayed: () => (refreshes = 0),
            onFatal: fail,
            onTokenRefused: () => void refreshToken(HlsClass),
        });
    };

    // The token ran out mid-playback (a paused tab, a long watch): sign the set again and carry on from here.
    const refreshToken = async (HlsClass: typeof Hls) => {
        if (refreshing || disposed) return;

        if (refreshes >= MAX_TOKEN_REFRESHES) return fail();

        refreshing = true;
        refreshes += 1;

        const resume = { at: video.currentTime, playing: !video.paused };
        const fresh = await options.refreshUrl().catch(() => null);

        refreshing = false;

        if (disposed) return;

        if (!fresh) return fail();

        destroy();
        start(HlsClass, fresh, resume);
    };

    void import('hls.js').then(({ default: HlsClass }) => {
        if (disposed) return;

        if (HlsClass.isSupported()) {
            options.onHls();

            return start(HlsClass, options.url, options.resume);
        }

        if (!video.canPlayType(NATIVE_HLS_TYPE)) return options.onFailed();

        video.addEventListener('loadedmetadata', resumeNative, { once: true });
        options.onNative(options.url);
    }, fail);

    return {
        setLevel(index) {
            if (hls) hls.currentLevel = index;
        },
        dispose() {
            disposed = true;
            video.removeEventListener('loadedmetadata', resumeNative);
            destroy();
        },
    };
}
