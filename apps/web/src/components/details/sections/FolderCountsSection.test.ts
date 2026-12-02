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
    const chevrons = document.querySelectorAll('svg').length;
    const labels = Array.from(document.querySelectorAll('a')).map((a) => a.getAttribute('aria-label'));
    const plainClasses = Array.from(document.querySelectorAll('div.px-2 p.text-xs')).map((p) => p.className);
    const linkClasses = Array.from(document.querySelectorAll('a p.text-xs')).map((p) => p.className);

    view.unmount();

    return { links, text, chevrons, linkClasses, labels, plainClasses };
}

describe('FolderCountsSection', () => {
    it('opens the folder kind view from each count, teal with a chevron', () => {
        const { links, text, chevrons, linkClasses } = show({ image: 12, video: 3, file: 1234 });

        expect(links).toEqual(['/browse/trip?kind=image', '/browse/trip?kind=video', '/browse/trip?kind=file']);
        expect(text).toContain('1,234');
        expect(chevrons).toBe(3);
        expect(linkClasses.every((c) => c.includes('text-primary'))).toBe(true);
    });

    it('leaves a count of 0 as plain text, without colour or chevron', () => {
        const { links, text, chevrons, plainClasses } = show({ image: 12, video: 0, file: 0 });

        expect(links).toEqual(['/browse/trip?kind=image']);
        expect(chevrons).toBe(1);
        expect(plainClasses).toHaveLength(2);
        expect(plainClasses.some((c) => c.includes('text-primary'))).toBe(false);
        expect(text).toContain('Videos');
        expect(text).not.toContain('in subfolders');
    });

    it("says the folder's own count on the link, with the rest on a muted line", () => {
        const child = toTestFolder('day-1', { kind_counts: { image: 4, video: 0, file: 0 } });
        const { links, text, labels } = show({ image: 12, video: 0, file: 0 }, { children: [child] });

        expect(links).toEqual(['/browse/trip?kind=image']);
        expect(text).toContain('8');
        expect(text).not.toContain('12');
        expect(text).toContain('4 in subfolders');
        expect(labels).toEqual(['Photos: 8, 4 in subfolders, open']);
    });

    it('shows a plain 0 and the muted line, with no link, when all the files sit in subfolders', () => {
        const child = toTestFolder('day-1', { kind_counts: { image: 12, video: 1, file: 0 } });
        const { links, text, chevrons } = show({ image: 12, video: 3, file: 0 }, { children: [child] });

        expect(links).toEqual(['/browse/trip?kind=video']);
        expect(chevrons).toBe(1);
        expect(text).toContain('12 in subfolders');
        expect(text).toContain('1 in subfolders');
        expect(text).toMatch(/Photos0/);
    });

    it('draws nothing for a locked folder', () => {
        expect(show({ image: 1, video: 1, file: 1 }, { locked: true })).toMatchObject({ links: [], text: '' });
    });
});
