// @vitest-environment jsdom
import { documentHref } from '@/lib/documentHref';
import { createRouter, createMemoryHistory } from '@tanstack/react-router';
import type { Document } from '@reverie/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mount } from '../../testing/render';
import { routeTree } from '../../routeTree.gen';
import { DocumentTile } from './DocumentTile';

const state = vi.hoisted(() => ({ selectOnly: vi.fn(), toggle: vi.fn(), selectRange: vi.fn() }));

vi.mock('@tanstack/react-router', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@tanstack/react-router')>()),
    useNavigate: () => () => {},
    useRouter: () => ({ state: { location: { state: {} } }, preloadRoute: () => Promise.resolve() }),
}));
vi.mock('@/lib/api/favourites', async () => (await import('../../testing/favourites')).noFavourites);
vi.mock('@/lib/hooks/useConfirmedDelete', () => ({ useConfirmedDelete: () => () => {} }));
vi.mock('@/lib/hooks/useIsMobile', () => ({ useIsMobile: () => false }));
vi.mock('@/lib/hooks/usePrefetchDocument', () => ({ usePrefetchDocument: () => ({ warm: () => {}, preloadRoute: () => {} }) }));
vi.mock('@/lib/selection', () => ({
    useSelectionOptional: () => ({
        isSelected: () => false,
        selectedIds: new Set(),
        anchorId: 'doc-0',
        selectOnly: state.selectOnly,
        toggle: state.toggle,
        selectRange: state.selectRange,
    }),
}));
vi.mock('./DocumentCard/DocumentThumbnail', () => ({ DocumentThumbnail: () => null }));

const doc = { id: 'doc-1', original_filename: 'note.txt', mime_type: 'text/plain', size_bytes: 1, created_at: '2026-01-01T00:00:00Z' } as Document;

let view: ReturnType<typeof mount>;

function mountTile() {
    view = mount(
        createElement(
            QueryClientProvider,
            { client: new QueryClient() },
            createElement(DocumentTile, { document: doc, getOrderedIds: () => ['doc-0', 'doc-1'], width: 100, height: 100 }),
        ),
    );

    return document.querySelector<HTMLAnchorElement>('[data-document-card] a')!;
}

/** Sends the click and says whether the page would have followed the link (nothing cancelled it). */
async function click(link: HTMLAnchorElement, init: ConstructorParameters<typeof MouseEvent>[1] = {}) {
    const event = new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ...init });

    await act(async () => void link.dispatchEvent(event));

    return event.defaultPrevented;
}

beforeEach(() => {
    state.selectOnly.mockClear();
    state.toggle.mockClear();
    state.selectRange.mockClear();
});

afterEach(() => view.unmount());

describe('the link of a tile', () => {
    it('has the href the router builds for the document page', () => {
        const router = createRouter({ routeTree, history: createMemoryHistory() });

        for (const id of ['0b8c5d1e-2f4a-4c7e-9a31-6d1e8f2b7c40', 'doc-1', 'a b/c']) {
            expect(documentHref(id)).toBe(router.buildLocation({ to: '/document/$id', params: { id } }).href);
        }

        expect(mountTile().getAttribute('href')).toBe('/document/doc-1');
    });

    it('selects only this document on a plain click, and never follows the link', async () => {
        const isCancelled = await click(mountTile());

        expect(isCancelled).toBe(true);
        expect(state.selectOnly).toHaveBeenCalledWith('doc-1');
    });

    it('toggles this document on a Cmd or Ctrl click, and never follows the link', async () => {
        const link = mountTile();

        expect(await click(link, { metaKey: true })).toBe(true);
        expect(await click(link, { ctrlKey: true })).toBe(true);
        expect(state.toggle).toHaveBeenCalledTimes(2);
        expect(state.toggle).toHaveBeenCalledWith('doc-1');
    });

    it('selects the range from the anchor on a Shift click, and never follows the link', async () => {
        const isCancelled = await click(mountTile(), { shiftKey: true });

        expect(isCancelled).toBe(true);
        expect(state.selectRange).toHaveBeenCalledWith('doc-0', 'doc-1', ['doc-0', 'doc-1']);
    });

    it('is left to the browser on a middle click, which sends no click at all', async () => {
        const link = mountTile();
        const event = new MouseEvent('auxclick', { bubbles: true, cancelable: true, button: 1 });

        await act(async () => void link.dispatchEvent(event));

        expect(event.defaultPrevented).toBe(false);
        expect(state.selectOnly).not.toHaveBeenCalled();
        expect(state.toggle).not.toHaveBeenCalled();
    });
});
