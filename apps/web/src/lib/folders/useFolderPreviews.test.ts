// @vitest-environment jsdom
import { FOLDER_PREVIEWS_MAX_IDS, type FolderPreviewPicture } from '@reverie/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement, useEffect, useRef } from 'react';
import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, waitFor, waitForIdle } from '../../testing/render';
import { ScrollContainerProvider } from '../ScrollContainerContext';
import { toBatches, toPreviews, useFolderPreviews, type FolderPreviews } from './useFolderPreviews';

const getPreviews = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api/folders', () => ({ foldersApi: { getPreviews } }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ isAuthenticated: true }) }));

const picture = (id: string): FolderPreviewPicture => ({ document_id: id, thumbnail_blurhash: null, thumbnail_url: `/t/${id}` });

/** An IntersectionObserver that sees what it is asked to watch and reports what a test tells it to. */
class ObserverStub {
    static all: ObserverStub[] = [];
    watched = new Set<Element>();

    constructor(private readonly callback: (entries: IntersectionObserverEntry[], observer: IntersectionObserver) => void) {
        ObserverStub.all.push(this);
    }

    observe(element: Element) {
        this.watched.add(element);
    }

    unobserve(element: Element) {
        this.watched.delete(element);
    }

    disconnect() {
        this.watched.clear();
    }

    /** Tells the page these tiles came near the screen, in one callback as the browser batches them. */
    see(elements: Element[]) {
        this.callback(
            elements.map((target) => ({ target, isIntersecting: true }) as IntersectionObserverEntry),
            this as unknown as IntersectionObserver,
        );
    }
}

let latest: FolderPreviews = new Map();
let client: QueryClient;
let unmountAll: Array<() => void> = [];

/** Animation frames the page asked for. A test runs them itself, so no time passes in the code under test. */
type FrameCallback = (time: number) => void;

const frames = new Map<number, FrameCallback>();
let lastFrame = 0;

async function runFrames() {
    await act(async () => {
        const due = Array.from(frames.values());

        frames.clear();
        due.forEach((callback) => callback(0));
    });
}

/** A page of tiles: each is a div that watches itself, as a FolderTile does. `ids` is what is drawn now. */
function Tiles({ ids }: { ids: string[] }) {
    const { previews, watch } = useFolderPreviews();
    const container = useRef<HTMLDivElement>(null);

    latest = previews;

    return createElement(
        'div',
        { ref: container },
        ids.map((id) => createElement(Tile, { key: id, id, watch })),
    );
}

function Tile({ id, watch }: { id: string; watch: (element: Element, id: string) => () => void }) {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => (ref.current ? watch(ref.current, id) : undefined), [watch, id]);

    return createElement('div', { ref, 'data-tile': id });
}

function mountPage(ids: string[]) {
    client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    const queryClient = client;
    const scroll = { current: document.createElement('div') };
    const page = (next: string[]) =>
        createElement(
            QueryClientProvider,
            { client: queryClient },
            createElement(ScrollContainerProvider, { value: scroll }, createElement(Tiles, { ids: next })),
        );

    const view = mount(page(ids));
    let isMounted = true;

    const unmount = () => {
        if (!isMounted) return;

        isMounted = false;
        view.unmount();
    };

    unmountAll.push(unmount);

    return { view: { render: view.render, unmount }, page };
}

const tileOf = (id: string) => document.querySelector(`[data-tile="${id}"]`)!;

/** The tiles come near the screen, the frame that collects them runs, and the request it sends (if any) is answered. */
async function see(ids: string[]) {
    await act(async () => ObserverStub.all[0]!.see(ids.map(tileOf)));
    await runFrames();
    await waitForIdle(client);
}

beforeEach(() => {
    ObserverStub.all = [];
    latest = new Map();
    getPreviews.mockReset();
    getPreviews.mockImplementation(async (ids: string[]) => Object.fromEntries(ids.map((id) => [id, [picture(`pic-${id}`)]])));
    vi.stubGlobal('IntersectionObserver', ObserverStub);
    frames.clear();
    lastFrame = 0;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameCallback) => {
        frames.set(++lastFrame, callback);

        return lastFrame;
    });
    vi.stubGlobal('cancelAnimationFrame', (handle: number) => frames.delete(handle));
});

afterEach(() => {
    unmountAll.forEach((unmount) => unmount());
    unmountAll = [];
    vi.unstubAllGlobals();
});

describe('useFolderPreviews', () => {
    it('asks nothing until a tile comes near the screen', async () => {
        mountPage(['a', 'b', 'c']);

        // No tile came near, so no frame was asked for and nothing can be on its way.
        expect(frames.size).toBe(0);
        expect(getPreviews).not.toHaveBeenCalled();
    });

    it('asks for the tiles on screen in one request, and not at all for the ones off screen', async () => {
        mountPage(['a', 'b', 'c', 'd', 'e']);

        await see(['a', 'b', 'c']);

        await waitFor(() => expect(latest.get('a')).toEqual([picture('pic-a')]));

        expect(getPreviews).toHaveBeenCalledTimes(1);
        expect(getPreviews).toHaveBeenCalledWith(['a', 'b', 'c']);
        expect(latest.has('d')).toBe(false);
    });

    it('turns the observer callbacks of one frame into one request', async () => {
        mountPage(['a', 'b', 'c', 'd']);

        await act(async () => {
            ObserverStub.all[0]!.see([tileOf('a'), tileOf('b')]);
            ObserverStub.all[0]!.see([tileOf('c'), tileOf('d')]);
        });

        expect(frames.size).toBe(1);

        await runFrames();
        await waitForIdle(client);

        expect(getPreviews).toHaveBeenCalledTimes(1);
        expect(getPreviews).toHaveBeenCalledWith(['a', 'b', 'c', 'd']);
    });

    it('asks only about the new tiles when more scroll in, and never about one again', async () => {
        mountPage(['a', 'b', 'c']);

        await see(['a', 'b']);
        await see(['a', 'b', 'c']);
        await see(['a', 'c']);

        expect(getPreviews.mock.calls).toEqual([[['a', 'b']], [['c']]]);
    });

    it('does not ask again about a tile that is drawn anew, as in a cross-fade', async () => {
        const { view, page } = mountPage(['a', 'b']);

        await see(['a', 'b']);
        await view.render(page(['b']));
        await view.render(page(['a', 'b']));
        await see(['a']);

        expect(frames.size).toBe(0);
        expect(getPreviews).toHaveBeenCalledTimes(1);
    });

    it('starts over on a page of its own: another folder asks about its tiles', async () => {
        const first = mountPage(['a']);

        await see(['a']);
        first.view.unmount();
        ObserverStub.all = [];

        mountPage(['a']);

        await see(['a']);

        expect(getPreviews).toHaveBeenCalledTimes(2);
    });

    it('splits more tiles than one request may carry', async () => {
        const ids = Array.from({ length: FOLDER_PREVIEWS_MAX_IDS + 5 }, (_, index) => `f${index}`);
        mountPage(ids);

        await see(ids);

        expect(getPreviews.mock.calls.map(([asked]) => asked.length)).toEqual([FOLDER_PREVIEWS_MAX_IDS, 5]);
    });

    it('answers the tiles of a failed request with no pictures, so they show their folder icon and stop pulsing', async () => {
        getPreviews.mockRejectedValue(new Error('Request failed'));

        mountPage(['a']);

        await see(['a']);
        await waitFor(() => expect(latest.get('a')).toEqual([]));
    });
});

describe('toBatches', () => {
    it('keeps ids in order, at most the most one request may carry in each', () => {
        const ids = Array.from({ length: FOLDER_PREVIEWS_MAX_IDS * 2 + 1 }, (_, index) => `f${index}`);

        expect(toBatches(ids).map((batch) => batch.length)).toEqual([FOLDER_PREVIEWS_MAX_IDS, FOLDER_PREVIEWS_MAX_IDS, 1]);
        expect(toBatches([])).toEqual([]);
    });
});

describe('toPreviews', () => {
    it('has no entry for a batch that has not answered', () => {
        expect(toPreviews([['a']], [{ data: undefined, isError: false } as never]).size).toBe(0);
    });
});
