// @vitest-environment jsdom
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toTestFolder } from '../../testing/folders';
import { mount } from '../../testing/render';
import { BrowseFolderView } from './BrowseFolderView';

// A subfolder of a closed lock: the tree does not list it, and its documents are refused.
const refused = { isAxiosError: true, response: { status: 403, data: { error: 'FOLDER_LOCKED', details: { folder_id: 'lock' } } } };
const state = vi.hoisted(() => ({ section: null as unknown, documents: [] as { id: string }[], error: null as unknown, isFetchingNextPage: false }));

vi.mock('@/lib/sections', () => ({ useCurrentSection: () => state.section }));
vi.mock('@/lib/vault', () => ({ useVault: () => ({ requestUnlock: () => Promise.resolve(false) }) }));
vi.mock('@/lib/api', () => ({
    firstPageTotal: () => state.documents.length,
    useInfiniteDocuments: () => ({
        data: { pages: [{ items: state.documents }] },
        error: state.error,
        isLoading: false,
        hasNextPage: false,
        isFetchingNextPage: state.isFetchingNextPage,
        fetchNextPage: () => {},
    }),
}));
vi.mock('./BrowseFrame', () => ({
    BrowseFrame: ({ children }: { children?: unknown }) => children,
    LoadFailedBanner: () => createElement('p', null, 'load failed'),
    SKELETON_DELAY_MS: 0,
}));
vi.mock('./BrowseHeader', async (importOriginal) => ({
    ...(await importOriginal<typeof import('./BrowseHeader')>()),
    FolderActions: () => createElement('span', null, 'Canvas Edit folder'),
}));
vi.mock('@/components/folders/LockedFolderNotice', () => ({ LockedFolderNotice: () => createElement('p', null, 'locked notice') }));
vi.mock('./SubfolderList', () => ({ SubfolderList: ({ folders }: { folders: unknown[] }) => createElement('p', null, `${folders.length} subfolders`) }));
vi.mock('./DocumentGrid', () => ({
    DocumentGrid: (props: { documents: unknown[]; layout: string; isMonthly: boolean }) =>
        createElement('p', null, `grid of ${props.documents.length} (${props.layout}, ${props.isMonthly ? 'by month' : 'no months'})`),
}));
vi.mock('./EmptyDocumentsState', () => ({ EmptyDocumentsState: () => createElement('p', null, 'drop files here') }));

function section(name: string, children = [] as ReturnType<typeof toTestFolder>[], kindCounts = { image: 3, video: 0, file: 0 }) {
    return toTestFolder('f', { name, children, kind_counts: kindCounts });
}

function show() {
    const view = mount(createElement(BrowseFolderView, { sectionId: 'f' }));
    const text = document.body.textContent;
    view.unmount();

    return text ?? '';
}

beforeEach(() => Object.assign(state, { section: null, documents: [], error: null, isFetchingNextPage: false }));

describe('BrowseFolderView', () => {
    it('says the folder is locked instead of passing for the whole library, under a closed lock', () => {
        state.error = refused;
        const view = mount(createElement(BrowseFolderView, { sectionId: 'under-lock' }));

        expect(document.querySelector('h1')?.textContent).toBe('Locked folder');
        expect(document.body.textContent).toContain('locked notice');
        expect(document.body.textContent).not.toContain('load failed');
        view.unmount();
    });

    it('opens on the folder files as a grid with names and no month headers, under the subfolders and the folder buttons', () => {
        state.section = section('Trips', [toTestFolder('a'), toTestFolder('b')]);
        state.documents = [{ id: '1' }, { id: '2' }, { id: '3' }];

        const text = show();

        expect(text).toContain('Trips');
        expect(text).toContain('Canvas Edit folder');
        expect(text.indexOf('2 subfolders')).toBeLessThan(text.indexOf('grid of 3 (named, no months)'));
    });

    it('shows a placeholder under the grid while the next page loads, and not otherwise', () => {
        state.section = section('Big', [], { image: 300, video: 0, file: 0 });
        state.documents = [{ id: '1' }];

        const hasPlaceholder = () => {
            const view = mount(createElement(BrowseFolderView, { sectionId: 'f' }));
            const found = document.querySelector('[data-testid="next-page-placeholder"]') !== null;
            view.unmount();

            return found;
        };

        expect(hasPlaceholder()).toBe(false);
        state.isFetchingNextPage = true;
        expect(hasPlaceholder()).toBe(true);
    });

    it('shows the empty state for a folder with no files and no subfolders, but not one with only subfolders', () => {
        state.section = section('Empty', [], { image: 0, video: 0, file: 0 });
        expect(show()).toContain('drop files here');

        state.section = section('Parent', [toTestFolder('a')], { image: 0, video: 0, file: 0 });
        expect(show()).not.toContain('drop files here');
    });

    it('says the load failed instead of an empty folder', () => {
        state.section = section('Trips');
        state.error = new Error('boom');

        expect(show()).toContain('load failed');
    });

    it('counts the files as the sidebar does, with how many sit in subfolders', () => {
        state.section = section('Trips', [toTestFolder('a', { kind_counts: { image: 2, video: 0, file: 0 } })], { image: 5, video: 0, file: 0 });

        expect(show()).toContain('5 files · 2 in subfolders');
    });
});
