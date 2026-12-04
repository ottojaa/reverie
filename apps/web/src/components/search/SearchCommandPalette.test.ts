// @vitest-environment jsdom
import { act, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toTestFolder } from '../../testing/folders';
import { findByText, mount, press, settle, typeInto, waitFor } from '../../testing/render';
import { SearchCommandPalette } from './SearchCommandPalette';

const navigate = vi.fn();
const fetchReadQuery = vi.fn<(q: string) => Promise<string>>();

// Two folders named alike: the one picked must be the one searched.
const bills = toTestFolder('bills-id', { name: 'Bills', path: '/Papers/Bills', parent_id: 'papers-id' });
const tree = [toTestFolder('papers-id', { name: 'Papers', path: '/Papers', children: [bills] }), toTestFolder('other-id', { name: 'Bills', path: '/Bills' })];

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));
vi.mock('@/lib/sections', () => ({ useSections: () => ({ data: tree }), useCurrentSection: () => null }));
vi.mock('@/lib/api/search', () => ({
    fetchReadQuery: (q: string) => fetchReadQuery(q),
    useSearch: () => ({ data: undefined, isLoading: false }),
    useQuickFilters: () => ({ data: [] }),
    useSearchSuggestions: (type: string) => ({ data: type === 'folder' ? ['/Papers/Bills'] : ['bill.pdf'], isLoading: false }),
}));

// The fade between the empty state and the results is not under test, and it runs on the animation clock: plain elements
// keep the DOM in step with the state, whatever the machine's speed.
vi.mock('motion/react', () => {
    const plain = ({ children, className }: { children?: unknown; className?: string }) => createElement('div', { className }, children as never);

    return { AnimatePresence: ({ children }: { children?: unknown }) => children, motion: { div: plain, span: plain } };
});

let view: ReturnType<typeof mount>;

beforeEach(() => {
    // The input's debounce is a timer in the code under test: the clock is the test's, moved by `pastDebounce`.
    vi.useFakeTimers();
    localStorage.clear();
    navigate.mockClear();
    fetchReadQuery.mockReset();
    view = mount(createElement(SearchCommandPalette, { open: true, onOpenChange: () => {}, initialQuery: 'bil' }));
});

afterEach(() => {
    view.unmount();
    vi.useRealTimers();
});

/** Moves the clock past the input's debounce (250 ms), which brings up the suggestion tabs and the preview. */
const pastDebounce = () => act(() => vi.advanceTimersByTimeAsync(300));

const input = () => document.body.querySelector<HTMLInputElement>('input')!;

describe('SearchCommandPalette folder suggestions', () => {
    it('scopes the search to the picked folder by id, with nothing typed left over', async () => {
        await pastDebounce();
        await waitFor(() => expect(findByText('button', 'Folders')).toBeDefined());
        await press(findByText('button', 'Folders'));
        await waitFor(() => expect(findByText('[cmdk-item]', '/Papers/Bills')).toBeDefined());
        await press(findByText('[cmdk-item]', '/Papers/Bills'));

        expect(navigate).toHaveBeenCalledWith({ to: '/search', search: expect.objectContaining({ q: '', folder_id: 'bills-id' }) });
        expect(input().value).toBe('');
    });

    it('does not teach the folder: token, which matches every folder of that name', async () => {
        await typeInto(input(), '');
        await pastDebounce();
        await waitFor(() => expect(document.body.textContent).toContain('Search your documents'));

        expect(document.body.textContent).not.toContain('folder:');
    });
});

describe('SearchCommandPalette submit', () => {
    const searchAll = () => findByText('[cmdk-item]', 'Search for');

    it('searches with the query the reader answers', async () => {
        fetchReadQuery.mockResolvedValue('bil type:receipt');
        await pastDebounce();
        await waitFor(() => expect(searchAll()).toBeDefined());
        await press(searchAll());
        await waitFor(() => expect(navigate).toHaveBeenCalled());

        expect(fetchReadQuery).toHaveBeenCalledWith('bil');
        expect(navigate).toHaveBeenCalledWith({ to: '/search', search: expect.objectContaining({ q: 'bil type:receipt' }) });
    });

    it('drops an answer that arrives after more typing', async () => {
        let answer: (q: string) => void = () => {};

        fetchReadQuery.mockReturnValue(new Promise((resolve) => (answer = resolve)));
        await pastDebounce();
        await waitFor(() => expect(searchAll()).toBeDefined());
        await press(searchAll());
        // The question is out; the reader types on; only then does the answer arrive.
        await waitFor(() => expect(fetchReadQuery).toHaveBeenCalledWith('bil'));
        await typeInto(input(), 'bills');
        answer('bil type:receipt');
        // The answer's reaction is a chain of promises with no timer in it: one turn runs it to its end.
        await settle();

        expect(navigate).not.toHaveBeenCalled();
    });

    it('reads a recent search again', async () => {
        fetchReadQuery.mockResolvedValue('kuitit type:receipt');
        localStorage.setItem('reverie_recent_searches', JSON.stringify([{ query: 'kuitit', timestamp: '2026-11-01T00:00:00.000Z' }]));
        view.unmount();
        view = mount(createElement(SearchCommandPalette, { open: true, onOpenChange: () => {} }));
        await waitFor(() => expect(findByText('[cmdk-item]', 'kuitit')).toBeDefined());
        await press(findByText('[cmdk-item]', 'kuitit'));
        await waitFor(() => expect(navigate).toHaveBeenCalled());

        expect(navigate).toHaveBeenCalledWith({ to: '/search', search: expect.objectContaining({ q: 'kuitit type:receipt' }) });
    });
});
