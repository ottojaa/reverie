// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { toTestFolder } from '../testing/folders';
import { mount, settle } from '../testing/render';
import { BrowsePage, type BrowsePageProps } from './Browse';

const navigate = vi.fn();
const api = vi.hoisted(() => ({ get: vi.fn() }));
const isMobile = vi.hoisted(() => vi.fn(() => false));

vi.mock('@tanstack/react-router', () => ({ useNavigate: () => navigate }));
vi.mock('@/lib/api/folders', () => ({ foldersApi: { ...api, getTree: () => Promise.resolve([toTestFolder('photos')]) } }));
vi.mock('@/lib/vault', () => ({ useVault: () => ({ requestUnlock: () => Promise.resolve(true) }) }));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ isAuthenticated: true }) }));
vi.mock('@/components/documents/BrowseDashboard', () => ({ BrowseDashboard: () => createElement('div', { 'data-page': 'folder-dashboard' }) }));
vi.mock('@/components/documents/BrowseKindView', () => ({ BrowseKindView: () => createElement('div', { 'data-page': 'kind-view' }) }));
vi.mock('@/components/documents/FolderPage', () => ({
    FolderPage: ({ kind }: { kind: string }) => createElement('div', { 'data-page': `folder-page:${kind}` }),
}));
vi.mock('@/components/documents/library/LibraryDashboard', () => ({ LibraryDashboard: () => createElement('div', { 'data-page': 'library-dashboard' }) }));
vi.mock('@/lib/hooks/useIsMobile', () => ({ useIsMobile: isMobile }));

const toApiError = (status: number) => Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status, data: {} } });

async function openFolder(sectionId: string) {
    const view = mount(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(BrowsePage, { sectionId })));

    await settle(10);
    view.unmount();
}

/** Mounts the page and says which view it drew. */
async function openPage(props: BrowsePageProps) {
    const view = mount(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(BrowsePage, props)));

    await settle(10);

    const drawn = [...document.querySelectorAll('[data-page]')].map((element) => element.getAttribute('data-page'));

    view.unmount();

    return drawn;
}

beforeEach(() => {
    vi.clearAllMocks();
    isMobile.mockReturnValue(false);
});

describe('BrowsePage', () => {
    it('leaves a folder that is gone for the top of the library', async () => {
        api.get.mockRejectedValue(toApiError(404));
        await openFolder('binned');

        expect(navigate).toHaveBeenCalledWith({ to: '/browse', replace: true });
    });

    it('stays on a folder the tree leaves out because its lock is closed', async () => {
        api.get.mockRejectedValue(toApiError(403));
        await openFolder('hidden');

        expect(api.get).toHaveBeenCalledWith('hidden');
        expect(navigate).not.toHaveBeenCalled();
    });

    it('asks nothing about a folder the tree lists', async () => {
        await openFolder('photos');

        expect(api.get).not.toHaveBeenCalled();
        expect(navigate).not.toHaveBeenCalled();
    });

    it('draws the desktop dashboard for the library when the pointer is fine', async () => {
        expect(await openPage({})).toEqual(['library-dashboard']);
    });

    it('draws the folder page for a library with a filter, as the dashboard cards link to it', async () => {
        expect(await openPage({ kind: 'image' })).toEqual(['folder-page:image']);
        expect(await openPage({ kind: 'all' })).toEqual(['folder-page:all']);
    });

    it('draws the folder page for a folder, with its filter or All', async () => {
        expect(await openPage({ sectionId: 'photos' })).toEqual(['folder-page:all']);
        expect(await openPage({ sectionId: 'photos', kind: 'video' })).toEqual(['folder-page:video']);
    });

    it('keeps the phone dashboard for the library and for a folder on a touch screen', async () => {
        isMobile.mockReturnValue(true);

        expect(await openPage({})).toEqual(['folder-dashboard']);
        expect(await openPage({ sectionId: 'photos' })).toEqual(['folder-dashboard']);
    });

    it('keeps the phone kind view for a kind on a touch screen, and the dashboard for All', async () => {
        isMobile.mockReturnValue(true);

        expect(await openPage({ kind: 'image' })).toEqual(['kind-view']);
        expect(await openPage({ sectionId: 'photos', kind: 'file' })).toEqual(['kind-view']);
        expect(await openPage({ kind: 'all' })).toEqual(['folder-dashboard']);
    });
});
