// @vitest-environment jsdom
import type { DocumentSearchResult } from '@reverie/shared';
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, press } from '../../../testing/render';
import { SearchTableRow } from './SearchResultsTable';

const base = {
    document_id: 'doc-1',
    display_name: 'Electricity bill',
    filename: 'bill.pdf',
    mime_type: 'application/pdf',
    format: 'pdf',
    category: null,
    tags: ['bill', 'energy', 'utilities'],
    taught_tags: ['home'],
    folder_id: 'f-1',
    folder_path: 'Documents/Housing',
    size_bytes: 2048,
    uploaded_at: '2026-01-01T00:00:00Z',
    extracted_date: null,
    snippet: null,
    match: 'words',
    thumbnail_urls: null,
} as unknown as DocumentSearchResult;

let view: ReturnType<typeof mount>;

function show(overrides: Partial<DocumentSearchResult>, handlers = { onClick: vi.fn(), onFolderClick: vi.fn() }) {
    view = mount(createElement(SearchTableRow, { result: { ...base, ...overrides }, ...handlers }));

    return handlers;
}

afterEach(() => view.unmount());

describe('a search table row', () => {
    it('shows the highlighted snippet, taught labels before the other tags, and the nearest folder', () => {
        show({ snippet: 'total <mark>receipt</mark> due' });

        expect(document.querySelector('mark')?.textContent).toBe('receipt');
        // Two tag slots, the taught label first
        expect(document.body.textContent).toContain('homebill');
        expect(document.querySelector('[title="Added by a taught label"]')?.textContent).toBe('home');
        expect(document.body.textContent).toContain('Housing');
        expect(document.body.textContent).not.toContain('utilities');
    });

    it('leaves a filename echo out unless it carries the highlight', () => {
        show({ snippet: 'bill.pdf' });

        expect(document.body.textContent).not.toContain('bill.pdf');
    });

    it('says when a document matched by meaning', () => {
        show({ match: 'meaning' });

        expect(document.body.textContent).toContain('Similar meaning');
    });

    it('opens the document on a click, and the folder alone on a click on the folder', async () => {
        const handlers = show({});

        await press(Array.from(document.querySelectorAll('span')).find((span) => span.textContent === 'Housing'));
        expect(handlers.onFolderClick).toHaveBeenCalledWith('f-1');
        expect(handlers.onClick).not.toHaveBeenCalled();

        await press(document.querySelector('button'));
        expect(handlers.onClick).toHaveBeenCalledOnce();
    });
});
