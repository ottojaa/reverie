// @vitest-environment jsdom
import { apiClient } from '@/lib/api/client';
import { ScrollContainerProvider } from '@/lib/ScrollContainerContext';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AxiosResponse } from 'axios';
import { act, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, settle } from '../../testing/render';
import { useSearchHarder, type SearchHarderState } from './useSearchHarder';
import { useSearchQuery, type SearchQueryState } from './useSearchQuery';

/** The `/search` URL params, held in memory: `navigate` replaces them and redraws whoever reads them. */
const url = vi.hoisted(() => {
    const listeners = new Set<() => void>();
    let search = { q: '', folder_id: undefined, sort_by: 'relevance', sort_order: 'desc', view: undefined };

    return {
        read: () => search,
        write(next: typeof search) {
            search = next;
            listeners.forEach((listener) => listener());
        },
        subscribe(listener: () => void) {
            listeners.add(listener);

            return () => listeners.delete(listener);
        },
    };
});

vi.mock('@tanstack/react-router', async () => {
    const { useCallback, useSyncExternalStore } = await import('react');

    return {
        useSearch: () => useSyncExternalStore(url.subscribe, url.read),
        useNavigate: () => useCallback(({ search }: { search: ReturnType<typeof url.read> }) => url.write(search), []),
    };
});

const TYPED = 'kuitit viime kuussa';
const READ = `${TYPED} type:receipt read:"type:receipt kuitit"`;

const answer = {
    data: { total: 0, document_total: 0, results: [], query: { original: TYPED, parsed: { text: TYPED, filters: {} } }, timing_ms: 1 },
} as unknown as AxiosResponse;

let client: QueryClient;
let search: SearchQueryState;
let harder: SearchHarderState;
let view: ReturnType<typeof mount> | undefined;

/** The two hooks wired as the search page wires them. */
function Probe() {
    search = useSearchQuery();
    harder = useSearchHarder({ q: search.q, folderId: search.folderId, sortBy: search.sortBy, sortOrder: search.sortOrder });

    return null;
}

/** The query library reports on a timer of its own, which a zero wait can end ahead of on a busy machine. */
function finish() {
    return settle(10);
}

async function open(q: string) {
    url.write({ ...url.read(), q });

    const probe = createElement(ScrollContainerProvider, { value: { current: null } }, createElement(Probe));
    view = mount(createElement(QueryClientProvider, { client }, probe));
    await finish();
}

async function pressEnter(text: string) {
    await act(async () => {
        await search.submit(text);
    });
    await finish();
}

/** Starts a run whose answer arrives when the test says so. */
async function startRun() {
    let release: () => void = () => {};

    const held = new Promise<AxiosResponse>((resolve) => (release = () => resolve(answer)));
    vi.spyOn(apiClient, 'post').mockReturnValue(held);
    harder.run();
    await finish();

    return async () => {
        release();
        await finish();
    };
}

let reads: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
    client = new QueryClient();
    reads = vi.spyOn(apiClient, 'get').mockResolvedValue({ data: { q: READ } });
});

afterEach(() => {
    view?.unmount();
    view = undefined;
    client.clear();
    vi.restoreAllMocks();
});

describe('Enter and search harder', () => {
    it('sends no read while a run is in progress, so its answer stays, and reads once it is over', async () => {
        await open(TYPED);
        const release = await startRun();

        await pressEnter(TYPED);

        expect(reads).not.toHaveBeenCalled();
        expect(search.q).toBe(TYPED);
        expect(harder.isRunning).toBe(true);

        await release();
        expect(harder.results).toEqual([]);

        await pressEnter(TYPED);

        expect(reads).toHaveBeenCalledTimes(1);
        expect(search.q).toBe(READ);
    });

    it('keeps the run when a filter stands before the words in the query', async () => {
        const q = 'category:receipt  lisbon';
        await open(q);
        const release = await startRun();

        await pressEnter('lisbon ');
        await release();

        expect(reads).not.toHaveBeenCalled();
        expect(search.q).toBe(q);
        expect(harder.results).toEqual([]);
    });

    it('reads new words entered during a run, which belongs to the old ones', async () => {
        await open('lisbon');
        const release = await startRun();

        await pressEnter(TYPED);
        await release();

        expect(reads).toHaveBeenCalledTimes(1);
        expect(search.q).toBe(READ);
        expect(harder.results).toBeUndefined();
    });
});
