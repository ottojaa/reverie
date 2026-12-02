// @vitest-environment jsdom
import { createElement, createRef, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { mount } from '../../testing/render';
import { Sidebar } from './Sidebar';

const route = vi.hoisted(() => ({
    pathname: '/browse',
    sectionId: undefined as string | undefined,
    kind: undefined as string | undefined,
    role: 'admin' as 'admin' | 'user',
}));

vi.mock('@tanstack/react-router', () => ({
    useLocation: () => ({ pathname: route.pathname }),
    useParams: () => ({ sectionId: route.sectionId }),
    useSearch: () => ({ kind: route.kind }),
    Link: ({ to, children, className }: { to: string; children?: ReactNode; className?: string }) => createElement('a', { href: to, className }, children),
}));
vi.mock('@/lib/auth', () => ({ useAuth: () => ({ user: { role: route.role, display_name: 'Maya', storage_used_bytes: 0, storage_quota_bytes: 0 } }) }));
vi.mock('@/lib/api/users', () => ({ useUser: () => ({ data: undefined }) }));
vi.mock('@/lib/sections', () => ({ useSections: () => ({ data: [], isLoading: false }) }));
vi.mock('./OrganizeContext', () => ({ useOrganize: () => ({ openOrganize: () => undefined }) }));
vi.mock('@/components/folderTree/FolderTree', () => ({ FolderTree: () => null }));
vi.mock('@/components/sections', () => ({ CreateSectionModal: () => null }));
vi.mock('./SidebarFooter', () => ({ SidebarFooter: () => null }));

type Where = { sectionId?: string; kind?: string; role?: 'admin' | 'user' };

function mountAt(pathname: string, where: Where = {}) {
    Object.assign(route, { pathname, sectionId: where.sectionId, kind: where.kind, role: where.role ?? 'admin' });

    return mount(createElement(Sidebar, { treeDragHandlersRef: createRef() }));
}

/** The labels of the sidebar links drawn as the current page (the logo link has no highlight). */
function highlightedAt(pathname: string, where: Where = {}): string[] {
    const view = mountAt(pathname, where);
    const labels = Array.from(document.querySelectorAll('aside a, nav a'))
        .filter((link) => link.classList.contains('text-sidebar-primary'))
        .map((link) => link.textContent?.replace(/\s+/g, ' ').trim() ?? '');

    view.unmount();

    return labels;
}

describe('Sidebar entries', () => {
    it('puts the one Folders label and the new-folder button on the same row', () => {
        const view = mountAt('/browse');
        const label = Array.from(document.querySelectorAll('p')).filter((p) => p.textContent === 'Folders');
        const add = document.querySelectorAll('button[aria-label="New folder"]');

        expect(label).toHaveLength(1);
        expect(add).toHaveLength(1);
        expect(label[0]?.parentElement).toBe(add[0]?.parentElement);
        view.unmount();
    });

    it('lists Library, Folders and Tools in order, with no Favourites', () => {
        const view = mountAt('/browse');
        const text = document.body.textContent ?? '';
        const order = ['Library', 'Recent', 'Photos', 'Videos', 'Files', 'Folders', 'Tools', 'Organize', 'Canvas', 'Duplicates', 'Assistant', 'Trash'];
        const positions = order.map((label) => text.indexOf(label));

        expect(positions.every((position) => position >= 0)).toBe(true);
        expect([...positions].sort((a, b) => a - b)).toEqual(positions);
        expect(text).not.toContain('Favourites');
        view.unmount();
    });

    it('hides the Assistant from a member', () => {
        const view = mountAt('/browse', { role: 'user' });

        expect(document.body.textContent).not.toContain('Assistant');
        view.unmount();
    });
});

describe('Sidebar highlight', () => {
    it('marks Recent on the library page', () => {
        expect(highlightedAt('/browse')).toEqual(['Recent']);
    });

    it.each([
        ['image', 'Photos'],
        ['video', 'Videos'],
        ['file', 'Files'],
    ])('marks %s as %s and not Recent', (kind, label) => {
        expect(highlightedAt('/browse', { kind })).toEqual([label]);
    });

    it.each([
        ['/trash', 'Trash'],
        ['/duplicates', 'Duplicates'],
        ['/canvas', 'Canvas'],
        ['/agent', 'Assistant'],
    ])('marks only its own entry on %s', (pathname, label) => {
        expect(highlightedAt(pathname)).toEqual([label]);
    });

    it.each(['/settings', '/search'])('marks nothing in the sidebar on %s', (pathname) => {
        expect(highlightedAt(pathname).filter((label) => label !== 'Settings')).toEqual([]);
    });

    it('does not mark Recent inside a folder', () => {
        expect(highlightedAt('/browse/photos', { sectionId: 'photos' })).toEqual([]);
    });
});
