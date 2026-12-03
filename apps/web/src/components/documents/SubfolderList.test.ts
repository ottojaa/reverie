// @vitest-environment jsdom
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { toTestFolder } from '../../testing/folders';
import { mount } from '../../testing/render';
import { SubfolderList } from './SubfolderList';

/** The router's link, drawn as an anchor that shows the search it was given. */
vi.mock('@tanstack/react-router', async () => {
    const { createElement } = await import('react');

    return {
        Link: ({ search, children }: { search?: object; children?: unknown }) =>
            createElement('a', { 'data-search': JSON.stringify(search ?? null) }, children as never),
    };
});
vi.mock('@/components/favourites/StarBadge', () => ({ FavouriteStar: () => null }));
vi.mock('@/components/folders/FolderPadlock', () => ({ FolderPadlock: () => null }));
vi.mock('@/components/ui/SectionIcon', () => ({ SectionIcon: () => null }));

/** The search each row's link carries. */
function rowSearches(props: { kind?: 'image' | 'video' | 'file' | 'all' }) {
    const view = mount(createElement(SubfolderList, { folders: [toTestFolder('lisbon'), toTestFolder('porto')], ...props }));
    const searches = [...document.querySelectorAll('a')].map((link) => link.getAttribute('data-search'));

    view.unmount();

    return searches;
}

describe('SubfolderList', () => {
    it('keeps the open filter on each folder link', () => {
        expect(rowSearches({ kind: 'image' })).toEqual(['{"kind":"image"}', '{"kind":"image"}']);
    });

    it('carries no filter under All, or when none is given (the touch dashboard)', () => {
        expect(rowSearches({ kind: 'all' })).toEqual(['{}', '{}']);
        expect(rowSearches({})).toEqual(['{}', '{}']);
    });
});
