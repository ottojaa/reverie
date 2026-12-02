// @vitest-environment jsdom
import { createElement, type ComponentProps } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { mount } from '../../testing/render';
import { SidebarFooter } from './SidebarFooter';

// The router is not under test here: plain anchors keep the DOM synchronous.
vi.mock('@tanstack/react-router', () => ({
    Link: ({ to, children, className, onClick }: { to: string; children: unknown; className?: string; onClick?: () => void }) =>
        createElement(
            'a',
            {
                href: to,
                className,
                onClick: (event: { preventDefault: () => void }) => {
                    event.preventDefault();
                    onClick?.();
                },
            },
            children as never,
        ),
}));

const GB = 1024 ** 3;
const member = { display_name: 'Maya', role: 'user' as const, storage_used_bytes: 2 * GB, storage_quota_bytes: 10 * GB };
const admin = { ...member, role: 'admin' as const };

function render(props: Partial<ComponentProps<typeof SidebarFooter>> = {}) {
    return mount(createElement(SidebarFooter, { user: member, pathname: '/browse', ...props }));
}

const linkLabels = () => [...document.querySelectorAll('a')].map((a) => a.textContent?.trim()).filter((label) => label && !label.includes('used'));

describe('SidebarFooter', () => {
    it('shows the user and their storage', () => {
        const view = render();

        expect(document.body.textContent).toContain('Maya');
        expect(document.body.textContent).toContain('2.15 GB of 10.74 GB used');
        view.unmount();
    });

    it('links straight to Settings for a member, with nothing to expand first', () => {
        const view = render();

        expect(linkLabels()).toEqual(['Settings']);
        expect(document.querySelector('button')).toBeNull();
        view.unmount();
    });

    it('links to Settings, Users and Server settings for an admin', () => {
        const view = render({ user: admin });

        expect(linkLabels()).toEqual(['Settings', 'Users', 'Server settings']);
        view.unmount();
    });

    it('marks the link of the current page', () => {
        const view = render({ user: admin, pathname: '/admin/users' });
        const current = [...document.querySelectorAll('a')].filter((a) => a.classList.contains('text-sidebar-primary')).map((a) => a.textContent?.trim());

        expect(current).toEqual(['Users']);
        view.unmount();
    });

    it('calls onClose when a link is followed', () => {
        const onClose = vi.fn();
        const view = render({ onClose });

        document.querySelector<HTMLAnchorElement>('a[href="/settings"]')!.click();

        expect(onClose).toHaveBeenCalled();
        view.unmount();
    });

    it('draws no user rows before the user has loaded, and still offers Settings', () => {
        const view = render({ user: null });

        expect(linkLabels()).toEqual(['Settings']);
        view.unmount();
    });
});
