import { isExpiredUrl, toQualityLevels, type QualityLevel } from './hls-playback';
import { applyResume, captureResume, type Resume } from './video-resume';

/** A URL signed this recently is not signed again, so a device clock running ahead cannot keep the player re-signing. */
const MIN_RESIGN_INTERVAL_MS = 60_000;

export interface SignedVideoUrls {
    hlsUrl: string | null;
    originalUrl: string | null;
}

interface OriginalOptions {
    video: HTMLVideoElement;
    originalUrl: string;
    hlsUrl: string;
    resume: Resume | null;
    refreshUrls: () => Promise<SignedVideoUrls | null>;
    /** The ladder's rungs, read from its master playlist so the menu can offer them while the original plays. */
    onLevels: (levels: QualityLevel[]) => void;
    /** The file does not play here; `resume` is where the stream should carry on. */
    onUnplayable: (resume: Resume) => void;
}

/** Sets the file as the element's source and reports once if it fails to play. Returns how to stop listening. */
function openFile(video: HTMLVideoElement, url: string, resume: Resume | null, onFailed: (resume: Resume) => void): () => void {
    let isPlaying = false;

    const onPlay = () => (isPlaying = true);

    // A failing element pauses itself, so `paused` no longer says what the viewer wanted by the time `error` arrives.
    const onPause = () => {
        if (!video.error) isPlaying = false;
    };

    const stop = () => {
        video.removeEventListener('loadedmetadata', onMetadata);
        video.removeEventListener('error', onError);
        video.removeEventListener('play', onPlay);
        video.removeEventListener('pause', onPause);
    };

    const fail = (at: Resume) => {
        stop();
        onFailed(at);
    };

    const onMetadata = () => {
        // A codec the browser lacks can load as sound only, without an error: no picture size gives it away.
        if (video.videoWidth === 0) return fail(resume ?? captureResume(video, null));

        applyResume(video, resume);
    };

    const onError = () => {
        // Nothing loaded yet: carry on from where this source was meant to start.
        if (video.readyState === 0 && resume) return fail(resume);

        fail({ at: video.currentTime, playing: isPlaying });
    };

    video.addEventListener('loadedmetadata', onMetadata, { once: true });
    video.addEventListener('error', onError);
    video.addEventListener('play', onPlay);
    video.addEventListener('pause', onPause);
    video.src = url;

    return stop;
}

/** Reads the rungs without playing them: hls.js loads the master playlist and stops there. */
function listLevels(url: string, onLevels: (levels: QualityLevel[]) => void): () => void {
    let stop = () => {};

    let disposed = false;

    void import('hls.js').then(
        ({ default: HlsClass }) => {
            if (disposed || !HlsClass.isSupported()) return;

            const hls = new HlsClass({ autoStartLoad: false });

            hls.on(HlsClass.Events.MANIFEST_PARSED, (_event, data) => onLevels(toQualityLevels(data.levels)));
            hls.loadSource(url);
            stop = () => hls.destroy();
        },
        () => undefined,
    );

    return () => {
        disposed = true;
        stop();
    };
}

/**
 * Plays the uploaded file itself in the `<video>`. A media element does not say why a source failed, so an expired
 * signature is told apart by the URL's own expiry: then it is signed again and playback carries on from the same
 * place. Any other failure is reported as unplayable. Returns the cleanup, which empties the element.
 */
export function playOriginal(options: OriginalOptions): () => void {
    const { video } = options;
    let disposed = false;
    let signedAt = 0;
    let url = options.originalUrl;
    let stopListing = listLevels(options.hlsUrl, options.onLevels);

    const onFailed = (resume: Resume) => void recover(resume);

    let stopListening = openFile(video, url, options.resume, onFailed);

    const recover = async (resume: Resume) => {
        if (!isExpiredUrl(url, Date.now()) || Date.now() - signedAt < MIN_RESIGN_INTERVAL_MS) return options.onUnplayable(resume);

        signedAt = Date.now();

        const fresh = await options.refreshUrls().catch(() => null);

        if (disposed) return;

        if (!fresh?.originalUrl) return options.onUnplayable(resume);

        url = fresh.originalUrl;
        stopListening = openFile(video, url, resume, onFailed);

        if (!fresh.hlsUrl) return;

        stopListing();
        stopListing = listLevels(fresh.hlsUrl, options.onLevels);
    };

    return () => {
        disposed = true;
        stopListening();
        stopListing();

        // A video that lost its renditions has already been given another source by the render.
        if (video.getAttribute('src') !== url) return;

        video.pause();
        video.removeAttribute('src');
        video.load();
    };
}
