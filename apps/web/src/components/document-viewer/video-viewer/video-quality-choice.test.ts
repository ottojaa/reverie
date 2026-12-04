// @vitest-environment jsdom
import type { ViewerProps } from '@/components/document-viewer/viewer-registry';
import { documentsApi } from '@/lib/api/documents';
import { findByText, mount, press, waitFor } from '@/testing/render';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QUALITY_PREFERENCE_STORAGE_KEY } from './hls-playback';
import { VideoViewMode } from './VideoViewMode';

/** Stands in for hls.js: reports a two-rung ladder for whatever it is given, and keeps the players for the assertions. */
const players = vi.hoisted(() => [] as { url: string; currentLevel: number; startPosition: number; attached: boolean; destroyed: boolean }[]);

vi.mock('hls.js', () => ({
    default: class {
        static Events = { MANIFEST_PARSED: 'parsed', LEVEL_SWITCHED: 'switched', FRAG_BUFFERED: 'buffered', ERROR: 'error' };
        static isSupported = () => true;
        url = '';
        currentLevel = -1;
        startPosition: number;
        attached = false;
        destroyed = false;
        private parsed: (event: string, data: unknown) => void = () => {};

        constructor(config: { startPosition?: number }) {
            this.startPosition = config.startPosition ?? -1;
            players.push(this);
        }

        on(event: string, listener: (event: string, data: unknown) => void) {
            if (event === 'parsed') this.parsed = listener;
        }

        loadSource(url: string) {
            this.url = url;
            queueMicrotask(() => this.parsed('parsed', { levels: [{ height: 480 }, { height: 1080 }] }));
        }

        attachMedia() {
            this.attached = true;
        }

        destroy() {
            this.destroyed = true;
        }
    },
}));

const NOTICE = 'Couldn’t play the original. Switched to Auto.';
const LATER = 4_000_000_000;
const KEY = 'a'.repeat(64);

function toDocument(id: string, expires: number) {
    return {
        id,
        file_url: `/files/${id}.mp4?e=${expires}&s=sig`,
        hls_url: `/files/hls/${expires}/sig/${KEY}/master.m3u8`,
    } as ViewerProps['document'];
}

function openViewer(document = toDocument('clip', LATER)) {
    const client = new QueryClient();
    const view = mount(
        createElement(QueryClientProvider, { client }, createElement(VideoViewMode, { document, fileUrl: `http://files${document.file_url}` } as ViewerProps)),
    );
    const video = window.document.querySelector('video')!;

    return { ...view, video };
}

const button = () => window.document.querySelector<HTMLButtonElement>('button[aria-label^="Video quality"]');
const status = () => window.document.querySelector('[role="status"]')?.textContent;

/** Waits for the manifest to be read, which is what puts the quality button on the player. */
const showsButton = () => waitFor(() => expect(button()).not.toBeNull());

async function pick(label: string) {
    await showsButton();
    await press(button());
    await waitFor(() => expect(findByText('[role="menuitemradio"]', label)).toBeDefined());
    await press(findByText('[role="menuitemradio"]', label));
}

/** Puts the element where a loaded source would have it. */
function setPosition(video: HTMLVideoElement, at: number, playing: boolean) {
    Object.defineProperties(video, {
        readyState: { configurable: true, value: 4 },
        currentTime: { configurable: true, writable: true, value: at },
        paused: { configurable: true, value: !playing },
    });
}

async function emit(video: HTMLVideoElement, event: 'loadedmetadata' | 'error' | 'play' | 'pause', videoWidth = 1920) {
    Object.defineProperty(video, 'videoWidth', { configurable: true, value: videoWidth });
    await act(async () => {
        video.dispatchEvent(new Event(event));
    });
}

describe('the video quality choice', () => {
    let view: ReturnType<typeof openViewer> | null = null;
    const play = vi.fn(() => Promise.resolve());

    beforeEach(() => {
        window.localStorage.clear();
        players.length = 0;
        play.mockClear();
        vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play);
        vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => {});
        vi.spyOn(HTMLMediaElement.prototype, 'load').mockImplementation(() => {});
    });

    afterEach(() => {
        view?.unmount();
        view = null;
        vi.restoreAllMocks();
    });

    it('starts on Auto and lists Original after Auto and the rungs', async () => {
        view = openViewer();
        await showsButton();
        await press(button());
        await waitFor(() => expect(window.document.querySelectorAll('[role="menuitemradio"]')).toHaveLength(4));

        const items = Array.from(window.document.querySelectorAll('[role="menuitemradio"]'));

        expect(items.map((item) => item.textContent)).toEqual(['Auto', '1080p', '480p', 'Original']);
        expect(items.map((item) => item.getAttribute('aria-checked'))).toEqual(['true', 'false', 'false', 'false']);
    });

    it('plays the file from the same place when Original is picked, and remembers it', async () => {
        view = openViewer();
        await showsButton();
        setPosition(view.video, 42, true);
        await pick('Original');
        await waitFor(() => expect(button()?.textContent).toBe('Original'));

        expect(players[0]!.destroyed).toBe(true);
        expect(view.video.getAttribute('src')).toBe(`http://files/files/clip.mp4?e=${LATER}&s=sig`);
        expect(window.localStorage.getItem(QUALITY_PREFERENCE_STORAGE_KEY)).toBe('"original"');

        view.video.currentTime = 0;
        await emit(view.video, 'loadedmetadata');
        await waitFor(() => {
            expect(view.video.currentTime).toBe(42);
            expect(play).toHaveBeenCalled();
        });
    });

    it('goes back to the stream from the same place, paused if it was paused', async () => {
        window.localStorage.setItem(QUALITY_PREFERENCE_STORAGE_KEY, '"original"');
        view = openViewer();
        await showsButton();
        setPosition(view.video, 17, false);
        await pick('480p');
        await waitFor(() => expect(button()?.textContent).toBe('480p'));

        const stream = players.at(-1)!;

        expect(view.video.getAttribute('src')).toBeNull();
        expect([stream.attached, stream.startPosition, stream.currentLevel]).toEqual([true, 17, 0]);
        expect(play).not.toHaveBeenCalled();
        // A rung belongs to the video it was picked on.
        expect(window.localStorage.getItem(QUALITY_PREFERENCE_STORAGE_KEY)).toBe('"original"');
    });

    it('opens the next video on the remembered Original, with its rungs on the menu', async () => {
        window.localStorage.setItem(QUALITY_PREFERENCE_STORAGE_KEY, '"original"');
        view = openViewer(toDocument('another', LATER));
        await showsButton();

        expect(view.video.getAttribute('src')).toContain('/files/another.mp4');
        expect(players.every((player) => !player.attached)).toBe(true);
        await press(button());
        await waitFor(() => expect(window.document.querySelectorAll('[role="menuitemradio"]')).toHaveLength(4));
    });

    it('plays the file of a video without renditions, with no menu, even when Original is remembered', async () => {
        window.localStorage.setItem(QUALITY_PREFERENCE_STORAGE_KEY, '"original"');
        view = openViewer({ ...toDocument('clip', LATER), hls_url: null });
        await waitFor(() => expect(view.video.getAttribute('src')).toBe(`http://files/files/clip.mp4?e=${LATER}&s=sig`));

        expect(button()).toBeNull();
        expect(players).toHaveLength(0);
    });

    it.each([
        ['a media error', 'error' as const, 1920],
        ['sound with no picture', 'loadedmetadata' as const, 0],
    ])('switches to Auto on %s, says so, and keeps the remembered choice', async (_name, event, videoWidth) => {
        window.localStorage.setItem(QUALITY_PREFERENCE_STORAGE_KEY, '"original"');
        view = openViewer();
        await showsButton();
        setPosition(view.video, 8, true);
        await emit(view.video, event, videoWidth);
        await waitFor(() => {
            expect(button()?.textContent).toBe('Auto');
            expect(status()).toBe(NOTICE);
            expect(players.at(-1)!.attached).toBe(true);
        });

        expect(window.localStorage.getItem(QUALITY_PREFERENCE_STORAGE_KEY)).toBe('"original"');
    });

    it('signs an expired file URL again instead of giving up on it', async () => {
        window.localStorage.setItem(QUALITY_PREFERENCE_STORAGE_KEY, '"original"');
        const fresh = vi.spyOn(documentsApi, 'get').mockResolvedValue(toDocument('clip', LATER));

        view = openViewer(toDocument('clip', 100));
        await showsButton();
        setPosition(view.video, 30, true);
        await emit(view.video, 'play');
        // As a browser does when a request fails mid-playback: the element pauses itself around the error.
        Object.defineProperty(view.video, 'error', { configurable: true, value: { code: 2 } });
        setPosition(view.video, 30, false);
        await emit(view.video, 'pause');
        await emit(view.video, 'error');
        await waitFor(() => {
            expect(fresh).toHaveBeenCalledTimes(1);
            expect(view.video.getAttribute('src')).toContain(`e=${LATER}`);
            expect(button()?.textContent).toBe('Original');
            expect(status()).toBe('');
        });

        view.video.currentTime = 0;
        await emit(view.video, 'loadedmetadata');
        await waitFor(() => {
            expect(view.video.currentTime).toBe(30);
            expect(play).toHaveBeenCalled();
        });
    });

    it('stays paused after signing again if the viewer had paused', async () => {
        window.localStorage.setItem(QUALITY_PREFERENCE_STORAGE_KEY, '"original"');
        vi.spyOn(documentsApi, 'get').mockResolvedValue(toDocument('clip', LATER));

        view = openViewer(toDocument('clip', 100));
        await showsButton();
        setPosition(view.video, 30, false);
        await emit(view.video, 'play');
        await emit(view.video, 'pause');
        await emit(view.video, 'error');
        // The file was signed again: only now can a source that plays nothing be told from one still waiting.
        await waitFor(() => expect(view.video.getAttribute('src')).toContain(`e=${LATER}`));

        view.video.currentTime = 0;
        await emit(view.video, 'loadedmetadata');
        await waitFor(() => expect(view.video.currentTime).toBe(30));

        expect(play).not.toHaveBeenCalled();
    });
});
