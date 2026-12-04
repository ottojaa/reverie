// @vitest-environment jsdom
import type { Document } from '@reverie/shared';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, createElement, type ReactElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, press, waitFor } from '../../testing/render';
import { TRIMMED_ON_PHONE_NOTE, VideoEditorPanel } from './VideoEditorPanel';
import { useVideoSave } from './video-viewer/useVideoSave';

const trimVideo = vi.hoisted(() => vi.fn());

vi.mock('@/lib/api/documents', () => ({ documentsApi: { trimVideo } }));
vi.mock('@/lib/socket', () => ({
    connectSocket: vi.fn(),
    ensureSocketConnected: vi.fn(async () => undefined),
    onJobEvents: vi.fn(() => () => undefined),
    subscribeToSession: vi.fn(),
    unsubscribeFromSession: vi.fn(),
}));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => vi.fn() }));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function videoDocument(isEdited: boolean): Document {
    return { id: 'doc-1', original_filename: 'holiday.mp4', is_edited: isEdited } as unknown as Document;
}

let view: ReturnType<typeof mount> | undefined;

afterEach(() => {
    view?.unmount();
    view = undefined;
    trimVideo.mockReset();
});

function showPanel(isEdited: boolean, onStateChange = vi.fn()) {
    view = mount(
        createElement(VideoEditorPanel, {
            document: videoDocument(isEdited),
            state: { renameValue: 'holiday', saveAsCopy: false },
            onStateChange,
            onCancel: vi.fn(),
            onSave: vi.fn(),
            isSaving: false,
        }),
    );

    return { onStateChange, checkbox: document.querySelector<HTMLButtonElement>('#video-save-as-copy') };
}

describe('the video editor panel', () => {
    it('lets an unedited video choose between replacing and copying', async () => {
        const { checkbox, onStateChange } = showPanel(false);

        expect(checkbox?.disabled).toBe(false);
        expect(checkbox?.getAttribute('data-state')).toBe('unchecked');
        expect(document.body.textContent).not.toContain(TRIMMED_ON_PHONE_NOTE);

        await press(checkbox);

        expect(onStateChange).toHaveBeenCalledWith({ saveAsCopy: true });
    });

    it('shows an edited video as saved as a copy, which cannot be turned off', async () => {
        const { checkbox, onStateChange } = showPanel(true);

        expect(checkbox?.disabled).toBe(true);
        expect(checkbox?.getAttribute('data-state')).toBe('checked');
        expect(document.body.textContent).toContain(TRIMMED_ON_PHONE_NOTE);

        await press(checkbox);
        await act(async () => {
            document.querySelector<HTMLLabelElement>('label[for="video-save-as-copy"]')?.click();
        });

        expect(onStateChange).not.toHaveBeenCalled();
    });
});

describe('saving a trimmed video', () => {
    async function save(isEdited: boolean): Promise<unknown> {
        trimVideo.mockResolvedValue({ jobId: 'job-1' });

        function Harness(): ReactElement {
            const { handleSave } = useVideoSave({ document: videoDocument(isEdited), start: 1, end: 4, saveAsCopy: false });

            return createElement('button', { id: 'save', onClick: () => void handleSave() });
        }

        view = mount(createElement(QueryClientProvider, { client: new QueryClient() }, createElement(Harness)));
        await press(document.querySelector('#save'));
        await waitFor(() => expect(trimVideo).toHaveBeenCalledTimes(1));

        return trimVideo.mock.calls[0]?.[1];
    }

    it('asks for a copy when the video was edited, because the server refuses to replace its file', async () => {
        expect(await save(true)).toMatchObject({ start: 1, end: 4, saveAsCopy: true });
    });

    it('replaces an unedited video when no copy was asked for', async () => {
        expect(await save(false)).toMatchObject({ start: 1, end: 4, saveAsCopy: false });
    });
});
