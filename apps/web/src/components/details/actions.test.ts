// @vitest-environment jsdom
import type { Document } from '@reverie/shared';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '../../testing/render';
import type { DocumentActionProps } from './registry';

// The actions open dialogs and call the API; only which buttons the user sees matters here.
vi.mock('@/components/document-viewer/SimilarImagesDialog', () => ({ SimilarImagesDialog: () => null }));
vi.mock('@/components/taught-labels/TeachLabelDialog', () => ({ TeachLabelDialog: () => null }));
vi.mock('@/lib/api/documents', () => ({ useDeleteDocuments: () => ({ isPending: false, mutate: () => {} }) }));
vi.mock('@/lib/api/taught-labels', () => ({ useRemoveLabelMatch: () => ({}) }));
vi.mock('@/lib/api/users', () => ({ useUser: () => ({}) }));
vi.mock('@/lib/confirm', () => ({ useConfirm: () => async () => false }));
vi.mock('@/lib/selection', () => ({ useSelection: () => ({ clear: () => {} }) }));
vi.mock('@tanstack/react-router', () => ({ useNavigate: () => () => {} }));

const { BATCH_ACTIONS, DOCUMENT_ACTIONS } = await import('./registry');

let view: ReturnType<typeof mount>;

const image = (id: string) => ({ id, mime_type: 'image/jpeg' }) as Document;
const pdf = (id: string) => ({ id, mime_type: 'application/pdf' }) as Document;

/** The labels of the buttons a list of actions draws for these documents. */
function buttonsFor(actions: React.ComponentType<DocumentActionProps>[], documents: Document[]): string[] {
    view = mount(createElement('div', null, ...actions.map((Action, index) => createElement(Action, { key: index, documents, source: 'selection' }))));

    return Array.from(document.querySelectorAll('button')).map((button) => button.textContent ?? '');
}

afterEach(() => view.unmount());

describe('details actions', () => {
    it('offers one image every action, Similar among them', () => {
        expect(buttonsFor(DOCUMENT_ACTIONS, [image('a')])).toEqual(['Download', 'Teach label…', 'Similar', 'Trash']);
    });

    it('offers one document that is not an image only Download and Trash', () => {
        expect(buttonsFor(DOCUMENT_ACTIONS, [pdf('a')])).toEqual(['Download', 'Trash']);
    });

    it('offers several documents the actions that apply to all of them, not Similar', () => {
        expect(buttonsFor(BATCH_ACTIONS, [image('a'), image('b'), pdf('c')])).toEqual(['Download', 'Teach label…', 'Trash']);
    });

    it.each([
        ['one document', DOCUMENT_ACTIONS, [image('a')]],
        ['several documents', BATCH_ACTIONS, [image('a'), image('b')]],
    ] as const)('puts Trash last for %s, as red text on a plain row rather than a filled red button, with no key beside it', (_, actions, documents) => {
        buttonsFor(actions, documents);
        const rows = Array.from(document.querySelectorAll('button'));
        const trash = rows[rows.length - 1]!;

        expect(trash.textContent).toBe('Trash');
        expect(trash.dataset.variant).toBe('ghost');
        expect(trash.className).toContain('text-destructive');
        expect(trash.querySelector('kbd')).toBeNull();
    });

    it('gives every action its own full-width row, no key on any of them (none has one today)', () => {
        buttonsFor(DOCUMENT_ACTIONS, [image('a')]);

        for (const row of Array.from(document.querySelectorAll('button'))) {
            expect(row.className).toContain('w-full');
            expect(row.querySelector('kbd')).toBeNull();
        }
    });
});
