// @vitest-environment jsdom
import { apiClient } from '@/lib/api/client';
import { ScrollContainerProvider } from '@/lib/ScrollContainerContext';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { AxiosResponse } from 'axios';
import { act, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount, waitFor } from '../../testing/render';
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

async function open(q: string) {
    url.write({ ...url.read(), q });

    const probe = createElement(ScrollContainerProvider, { value: { current: null } }, createElement(Probe));
    view = mount(createElement(QueryClientProvider, { client }, probe));
}

/** Presses Enter, and has the read (if one is sent) answered: `submit` resolves once the read has been applied or dropped. */
async function pressEnter(text: string) {
    await act(async () => {
        await search.submit(text);
    });
}

/** Starts a run whose answer arrives when the test says so. */
async function startRun() {
    let release: () => void = () => {};

    const held = new Promise<AxiosResponse>((resolve) => (release = () => resolve(answer)));
    vi.spyOn(apiClient, 'post').mockReturnValue(held);
    await act(async () => harder.run());
    await waitFor(() => expect(harder.isRunning).toBe(true));

    const [mutation] = client.getMutationCache().findAll({ mutationKey: ['search-harder'] });

    // The answer has arrived when the run is done, whether or not the cache still holds it.
    return async () => {
        release();
        await waitFor(() => expect(mutation?.state.status).toBe('success'));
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
        await waitFor(() => expect(harder.results).toEqual([]));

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
        await waitFor(() => expect(harder.results).toEqual([]));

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
        // The run belonged to the old words, so the cache dropped it and its answer comes to nothing.
        expect(client.getMutationCache().findAll({ mutationKey: ['search-harder'] })).toHaveLength(0);
        expect(harder.results).toBeUndefined();
    });
});
