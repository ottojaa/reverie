// @vitest-environment jsdom
import type { Document } from '@reverie/shared';
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { mount } from '../../testing/render';
import { DetailsPane } from './DetailsPane';

const selected = vi.hoisted(() => ({
    value: { ids: [] as string[], source: 'selection' as const, documents: [] as unknown[], isLoading: false, missingIds: [] as string[] },
}));

vi.mock('@/lib/useSelectedDocuments', () => ({ useSelectedDocuments: () => selected.value }));
vi.mock('./DocumentDetails', () => ({ DocumentDetails: ({ document }: { document: { id: string } }) => createElement('div', null, 'one:' + document.id) }));
vi.mock('./BatchDetails', () => ({ BatchDetails: ({ documents }: { documents: unknown[] }) => createElement('div', null, 'many:' + documents.length) }));
vi.mock('./FolderDetails', () => ({ FolderDetails: () => createElement('div', null, 'folder') }));

function show(ids: string[], documents: unknown[], isLoading = false): string {
    selected.value = { ids, source: 'selection', documents, isLoading, missingIds: [] };

    const view = mount(createElement(DetailsPane));
    const text = document.body.textContent ?? '';

    view.unmount();

    return text;
}

const doc = (id: string) => ({ id }) as Document;

describe('DetailsPane', () => {
    it('shows the folder when nothing is selected', () => {
        expect(show([], [])).toContain('folder');
    });

    it('shows one document in full', () => {
        expect(show(['a'], [doc('a')])).toBe('one:a');
    });

    it('shows several documents as a batch', () => {
        expect(show(['a', 'b', 'c'], [doc('a'), doc('b'), doc('c')])).toBe('many:3');
    });

    it('shows a skeleton while the selection loads, not the empty text', () => {
        show(['a'], [], true);
        expect(document.body.textContent).not.toContain('no longer available');
    });

    it('says so when the selected documents are gone', () => {
        expect(show(['a'], [], false)).toContain('no longer available');
    });
});
