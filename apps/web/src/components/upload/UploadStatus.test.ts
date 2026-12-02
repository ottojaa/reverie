// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { toTestFolder } from '../../testing/folders';
import { findByText, mount, press, settle } from '../../testing/render';
import { UploadStatus } from './UploadStatus';

const state = vi.hoisted(() => ({ tree: [] as unknown[], isPopoverOpen: false, files: [] as unknown[] }));

vi.mock('@tanstack/react-router', () => ({ useParams: () => ({ sectionId: 'photos' }) }));
vi.mock('@/lib/api/folders', () => ({
    foldersApi: { get: () => Promise.reject(Object.assign(new Error('Request failed'), { isAxiosError: true, response: { status: 404 } })) },
}));
vi.mock('@/lib/sections', async (importOriginal) => ({
    ...(await importOriginal<typeof import('@/lib/sections')>()),
    useSections: () => ({ data: state.tree }),
}));
vi.mock('@/lib/upload', () => ({
    isRetryable: () => false,
    useUpload: () => ({
        files: state.files,
        isPopoverOpen: state.isPopoverOpen,
        setIsPopoverOpen: () => {},
        stats: { total: state.files.length, queued: state.files.length, uploading: 0, processing: 0, complete: 0, error: 0 },
        isUploading: false,
        uploadBytesLoaded: 0,
        uploadBytesTotal: 0,
        clearCompleted: () => {},
        clearFailed: () => {},
        recordCompletedDocumentIds: () => {},
    }),
}));
vi.mock('@/lib/hash/useFileHashes', () => ({ useFileHashes: () => ({}) }));
vi.mock('./useUploadCheck', () => ({ useUploadCheck: () => ({ review: null, isChecking: false, isHashing: false }) }));
vi.mock('./UploadFileItem', () => ({ UploadFileItem: () => null }));
vi.mock('./UploadDestinationMenu', () => ({
    UploadDestinationMenu: ({ folderId, onPick }: { folderId: string | null; onPick: (id: string) => void }) =>
        createElement('button', { onClick: () => onPick('trips') }, 'To: ' + folderId),
}));

function element(client: QueryClient) {
    return createElement(QueryClientProvider, { client }, createElement(UploadStatus));
}

describe('UploadStatus', () => {
    it('shows nothing while no file is queued', () => {
        state.files = [];
        const view = mount(element(new QueryClient()));

        expect(document.body.textContent).toBe('');
        view.unmount();
    });

    it('says what is waiting and where it goes, without opening the queue', () => {
        state.files = [{ id: '1', file: new File(['x'], 'note.txt'), status: 'queued' }];
        state.tree = [toTestFolder('photos')];
        state.isPopoverOpen = false;
        const view = mount(element(new QueryClient()));

        expect(document.body.textContent).toContain('1 ready');
        expect(findByText('button', 'Upload to')).toBeDefined();
        expect(findByText('button', 'To: photos')).toBeUndefined();
        view.unmount();
    });

    it('goes back to the page folder when the picked one is trashed', async () => {
        const client = new QueryClient();

        state.files = [{ id: '1', file: new File(['x'], 'note.txt'), status: 'queued' }];
        state.tree = [toTestFolder('photos'), toTestFolder('trips')];
        state.isPopoverOpen = true;
        const view = mount(element(client));

        await press(findByText('button', 'To: photos'));
        expect(findByText('button', 'To: trips')).toBeDefined();

        state.tree = [toTestFolder('photos')];
        view.render(element(client));
        await settle(10);

        expect(findByText('button', 'To: photos')).toBeDefined();
        view.unmount();
    });
});
