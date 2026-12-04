// @vitest-environment jsdom
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toTestFolder } from '../../testing/folders';
import { mount } from '../../testing/render';
import { FolderPage } from './FolderPage';

const documents = vi.hoisted(() => ({ error: null as Error | null, items: [] as unknown[] }));
/** A stand-in component that only says which part of the page it is. */
const part = vi.hoisted(() => async (name: string) => {
    const { createElement } = await import('react');

    return () => createElement('div', { 'data-part': name });
});

/** A stand-in frame that draws its header, then its content. */
const frame = vi.hoisted(() => async () => {
    const { createElement, Fragment } = await import('react');

    return ({ header, children }: { header?: unknown; children?: unknown }) => createElement(Fragment, null, header as never, children as never);
});

vi.mock('@tanstack/react-router', () => ({
    useNavigate: () => vi.fn(),
    useRouter: () => ({ subscribe: () => vi.fn(), history: { back: vi.fn() }, state: { location: { state: {} } } }),
}));
vi.mock('@tanstack/react-query', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@tanstack/react-query')>()),
    useQueryClient: () => ({ getQueryState: () => undefined }),
}));
vi.mock('@/lib/browse/dive/usePrefetchFolder', () => ({ usePrefetchFolder: () => vi.fn() }));
vi.mock('@/lib/sections', () => ({
    useCurrentSection: () => ({ ...toTestFolder('trip'), children: [toTestFolder('lisbon')] }),
    useSections: () => ({ data: [] }),
}));
vi.mock('@/lib/api', () => ({
    useInfiniteDocuments: () => ({
        data: { pages: [{ items: documents.items }] },
        error: documents.error,
        isLoading: false,
        fetchNextPage: vi.fn(),
        hasNextPage: false,
        isFetchingNextPage: false,
    }),
    useDocumentSummary: () => ({ data: undefined }),
}));
vi.mock('@/lib/hooks/useLockedFolderPrompt', () => ({ useLockedFolderPrompt: () => ({ isLocked: false, unlock: vi.fn() }) }));
vi.mock('@/lib/browse/useBrowseLayout', () => ({ useBrowseLayout: () => ['cards', vi.fn()] }));
vi.mock('@/lib/browse/zoom/useZoom', () => ({ useZoom: () => undefined }));
vi.mock('@/lib/browse/usePageSwitch', () => ({ usePageSwitch: () => ({ begin: vi.fn(), hasSwitched: false, origins: null }) }));
vi.mock('./BrowseFrame', async () => ({
    BrowseFrame: await frame(),
    LoadFailedBanner: await part('banner'),
    SKELETON_DELAY_MS: 0,
}));
vi.mock('./BrowseHeader', () => ({
    BrowseHeader: ({ children }: { children?: unknown }) => children,
    EditFolderButton: () => null,
    FolderProcessingBadge: () => null,
}));
vi.mock('./BrowseLayoutSwitch', () => ({ BrowseLayoutSwitch: () => null }));
vi.mock('./KindFilter', () => ({ KindFilter: () => null }));
vi.mock('./FolderTiles', async () => ({ FolderTiles: await part('tiles') }));
vi.mock('./FolderFiles', async () => ({ FolderFiles: await part('files') }));

/** Which parts of the page are drawn, in order. */
function drawnParts() {
    const view = mount(createElement(FolderPage, { sectionId: 'trip', kind: 'all' }));
    const parts = [...document.querySelectorAll('[data-part]')].map((element) => element.getAttribute('data-part'));

    view.unmount();

    return parts;
}

beforeEach(() => {
    documents.error = null;
    documents.items = [{ id: 'a' }];
});

describe('FolderPage', () => {
    it('draws the subfolders over the files', () => {
        expect(drawnParts()).toEqual(['tiles', 'files']);
    });

    it('keeps the subfolders when the files fail to load: they come from the folder tree, not from the files', () => {
        documents.error = new Error('Request failed');

        expect(drawnParts()).toEqual(['banner', 'tiles']);
    });
});
