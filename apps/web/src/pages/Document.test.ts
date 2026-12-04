// @vitest-environment jsdom
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, press, waitFor } from '../testing/render';
import { DocumentPage } from './Document';

const stepping = vi.hoisted(() => ({ position: 2, total: 5, hasPrevious: true, hasNext: true, step: vi.fn() }));

vi.mock('@tanstack/react-router', () => ({ useParams: () => ({ id: 'doc-1' }) }));
vi.mock('@/lib/api', () => ({
    useDocument: () => ({
        data: { id: 'doc-1', original_filename: 'holiday.jpg', mime_type: 'image/jpeg', file_url: null },
        isLoading: false,
        error: null,
    }),
}));
vi.mock('@/lib/hooks/useLockedFolderPrompt', () => ({ useLockedFolderPrompt: () => ({ isLocked: false, unlock: vi.fn() }) }));
vi.mock('@/lib/stepping/useStepping', () => ({ useStepping: () => stepping, useStepFrom: () => ({}) }));
vi.mock('@/lib/stepping/useStepKeys', () => ({ useStepKeys: vi.fn() }));
vi.mock('@/lib/useDocumentStatus', () => ({ useDocumentStatus: vi.fn() }));
// The real image viewer loads a crop library on first use; a test that ends before it has loaded leaves that import to fail in a torn-down environment.
vi.mock('@/components/document-viewer/viewer-registry', () => ({ getViewerLoader: () => async () => ({ default: () => null }) }));
vi.mock('@/components/document-viewer/insights/InsightPanel', () => ({ InsightPanel: () => null }));
vi.mock('@/components/document-viewer/ViewerToolbar', () => ({
    ViewerToolbar: ({ onToggleEdit }: { onToggleEdit: () => void }) =>
        createElement('button', { type: 'button', 'data-testid': 'toggle-edit', onClick: onToggleEdit }, 'Edit'),
}));

// jsdom has no CSS.escape, which the arrows use to find the picture they sit in.
vi.stubGlobal('CSS', { escape: (value: string) => value });

let view: ReturnType<typeof mount> | undefined;

afterEach(() => {
    view?.unmount();
    view = undefined;
    stepping.step.mockReset();
});

const arrows = () => [...document.body.querySelectorAll('button[aria-label="Previous"], button[aria-label="Next"]')];

async function openPage() {
    view = mount(createElement(DocumentPage));
    // The page has drawn once its toolbar is there; the arrows come with it or not at all.
    await waitFor(() => expect(document.querySelector('[data-testid="toggle-edit"]')).not.toBeNull());
}

describe('the step arrows on the document page', () => {
    it('are drawn outside edit mode', async () => {
        await openPage();

        expect(arrows().map((arrow) => arrow.getAttribute('aria-label'))).toEqual(['Previous', 'Next']);
    });

    it('are gone while a photo is in edit mode, so nothing can step away from an unsaved edit', async () => {
        await openPage();
        await press(document.querySelector('[data-testid="toggle-edit"]'));

        expect(arrows()).toEqual([]);
    });

    it('come back when edit mode ends', async () => {
        await openPage();
        await press(document.querySelector('[data-testid="toggle-edit"]'));
        await press(document.querySelector('[data-testid="toggle-edit"]'));

        expect(arrows()).toHaveLength(2);
    });
});
