// @vitest-environment jsdom
import type { Document } from '@reverie/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, settle } from '../testing/render';
import { SelectionProvider, useSelection } from './selection';
import { useSelectedDocuments, type SelectedDocuments } from './useSelectedDocuments';

const route = vi.hoisted(() => ({ viewerId: undefined as string | undefined }));
const api = vi.hoisted(() => ({ get: vi.fn<(id: string) => Promise<unknown>>() }));

vi.mock('@tanstack/react-router', () => ({
    useMatch: () => (route.viewerId ? { params: { id: route.viewerId } } : undefined),
}));
vi.mock('./auth', () => ({ useAuth: () => ({ isAuthenticated: true }) }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ isAuthenticated: true }) }));
vi.mock('@/lib/api/documents', () => ({ documentsApi: { get: api.get } }));

function toDoc(id: string, tags: string[] = []): Document {
    return { id, original_filename: id + '.jpg', size_bytes: 10, tags: tags.map((name) => ({ name, source: 'llm' })) } as unknown as Document;
}

const tagsOf = (document: Document | undefined) => (document?.tags ?? []).map((tag) => tag.name);

interface Harness {
    client: QueryClient;
    latest: () => SelectedDocuments;
    select: (ids: string[]) => void;
    unmount: () => void;
}

function setUp(): Harness {
    const client = new QueryClient({ defaultOptions: { queries: { gcTime: Infinity } } });
    let result!: SelectedDocuments;
    let selectMany!: (ids: string[]) => void;

    function Probe() {
        result = useSelectedDocuments();
        selectMany = useSelection().selectMany;

        return null;
    }

    const view = mount(createElement(QueryClientProvider, { client }, createElement(SelectionProvider, null, createElement(Probe))));

    return { client, latest: () => result, select: (ids) => act(() => selectMany(ids)), unmount: view.unmount };
}

function seedList(client: QueryClient, documents: Document[], updatedAt: number, key: unknown[] = ['documents', { folder: 'a' }]) {
    client.setQueryData(key, { items: documents, total: documents.length }, { updatedAt });
}

afterEach(() => {
    route.viewerId = undefined;
    api.get.mockReset();
});

describe('useSelectedDocuments', () => {
    it('resolves the selection from the list caches without a request', () => {
        const h = setUp();

        seedList(h.client, [toDoc('a'), toDoc('b'), toDoc('c')], 1);
        h.select(['a', 'c']);

        expect(h.latest().documents.map((d) => d.id)).toEqual(['a', 'c']);
        expect(h.latest().isLoading).toBe(false);
        expect(api.get).not.toHaveBeenCalled();
        h.unmount();
    });

    it('reads infinite lists too', () => {
        const h = setUp();

        h.client.setQueryData(['documents', 'infinite', {}], { pages: [{ items: [toDoc('a')] }, { items: [toDoc('b')] }], pageParams: [] });
        h.select(['b']);

        expect(h.latest().documents.map((d) => d.id)).toEqual(['b']);
        h.unmount();
    });

    it('shows a setQueryData made after the selection', () => {
        const h = setUp();

        seedList(h.client, [toDoc('a', ['old'])], 1);
        h.select(['a']);
        act(() => {
            h.client.setQueryData(['document', 'a'], toDoc('a', ['taught']));
        });

        expect(tagsOf(h.latest().documents[0])).toEqual(['taught']);
        h.unmount();
    });

    it('prefers a newer list over a stale per-document entry', () => {
        const h = setUp();

        h.client.setQueryData(['document', 'a'], toDoc('a', ['stale']), { updatedAt: 1 });
        h.select(['a']);
        act(() => seedList(h.client, [toDoc('a', ['fresh'])], 2));

        expect(tagsOf(h.latest().documents[0])).toEqual(['fresh']);
        h.unmount();
    });

    it('keeps a per-document write that is newer than the list', () => {
        const h = setUp();

        seedList(h.client, [toDoc('a', ['listed'])], 1);
        h.client.setQueryData(['document', 'a'], toDoc('a', ['written']), { updatedAt: 2 });
        h.select(['a']);

        expect(tagsOf(h.latest().documents[0])).toEqual(['written']);
        h.unmount();
    });

    it('shows a list refetch when there is no per-document entry', () => {
        const h = setUp();

        seedList(h.client, [toDoc('a', ['before'])], 1);
        h.select(['a']);
        act(() => seedList(h.client, [toDoc('a', ['after'])], 2));

        expect(tagsOf(h.latest().documents[0])).toEqual(['after']);
        h.unmount();
    });

    it('fetches only the ids no cache holds, and reports loading until they arrive', async () => {
        const h = setUp();

        api.get.mockImplementation((id) => Promise.resolve(toDoc(id, ['fetched'])));
        seedList(h.client, [toDoc('a')], 1);
        h.select(['a', 'x', 'y']);

        expect(h.latest().isLoading).toBe(true);
        expect(h.latest().documents.map((d) => d.id)).toEqual(['a']);

        await settle();

        expect(api.get.mock.calls.map(([id]) => id).sort()).toEqual(['x', 'y']);
        expect(h.latest().isLoading).toBe(false);
        expect(h.latest().documents.map((d) => d.id)).toEqual(['a', 'x', 'y']);
        h.unmount();
    });

    it('drops an id whose fetch failed and reports it as missing', async () => {
        const h = setUp();

        api.get.mockRejectedValue(new Error('gone'));
        h.select(['x']);
        await settle();

        expect(h.latest().documents).toEqual([]);
        expect(h.latest().missingIds).toEqual(['x']);
        expect(h.latest().isLoading).toBe(false);
        h.unmount();
    });

    it('is about the open document on the viewer route, whatever is selected', () => {
        const h = setUp();

        route.viewerId = 'v';
        seedList(h.client, [toDoc('a'), toDoc('v')], 1);
        h.select(['a']);

        expect(h.latest().source).toBe('viewer');
        expect(h.latest().documents.map((d) => d.id)).toEqual(['v']);
        h.unmount();
    });

    it('is empty with nothing selected', () => {
        const h = setUp();

        expect(h.latest().ids).toEqual([]);
        expect(h.latest().isLoading).toBe(false);
        h.unmount();
    });
});
