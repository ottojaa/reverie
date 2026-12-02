// @vitest-environment jsdom
import { createElement } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { toTestFolder } from '../../../testing/folders';
import { mount } from '../../../testing/render';
import { FolderCountsSection } from './FolderCountsSection';

vi.mock('@tanstack/react-router', () => ({
    Link: ({
        params,
        search,
        children,
        className,
        ...rest
    }: {
        params: { sectionId: string };
        search: { kind: string };
        children: unknown;
        className?: string;
    }) => createElement('a', { href: `/browse/${params.sectionId}?kind=${search.kind}`, className, ...rest }, children as never),
}));

function show(counts: { image: number; video: number; file: number }, overrides = {}) {
    const view = mount(createElement(FolderCountsSection, { folder: toTestFolder('trip', { kind_counts: counts, ...overrides }) }));
    const links = Array.from(document.querySelectorAll('a')).map((a) => a.getAttribute('href'));
    const text = document.body.textContent ?? '';

    view.unmount();

    return { links, text };
}

describe('FolderCountsSection', () => {
    it('opens the folder kind view from each count', () => {
        const { links, text } = show({ image: 12, video: 3, file: 1234 });

        expect(links).toEqual(['/browse/trip?kind=image', '/browse/trip?kind=video', '/browse/trip?kind=file']);
        expect(text).toContain('1,234');
    });

    it('leaves a count of 0 as plain text, not a link', () => {
        const { links, text } = show({ image: 12, video: 0, file: 0 });

        expect(links).toEqual(['/browse/trip?kind=image']);
        expect(text).toContain('Videos');
        expect(text).toContain('Files');
    });

    it("leaves a count plain when all its files sit in subfolders, since the view lists only the folder's own", () => {
        const child = toTestFolder('day-1', { kind_counts: { image: 12, video: 1, file: 0 } });
        const { links, text } = show({ image: 12, video: 3, file: 0 }, { children: [child] });

        expect(links).toEqual(['/browse/trip?kind=video']);
        expect(text).toContain('12');
    });

    it('draws nothing for a locked folder', () => {
        expect(show({ image: 1, video: 1, file: 1 }, { locked: true })).toEqual({ links: [], text: '' });
    });
});
