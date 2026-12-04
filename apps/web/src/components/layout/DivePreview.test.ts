// @vitest-environment jsdom
import { usePreview } from '@/lib/browse/dive/preview-context';
import { freezePreview, hidePreview, showPreview } from '@/lib/browse/dive/previewHost';
import { useScrollContainer } from '@/lib/ScrollContainerContext';
import { createElement, useLayoutEffect } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount, settle } from '../../testing/render';
import { DivePreview } from './DivePreview';

// A stand-in for the page: its content element is reported as a preview's content is, and its scroller is moved as the real frame does.
function StandInPage() {
    const preview = usePreview();
    const scroller = useScrollContainer();

    useLayoutEffect(() => {
        if (scroller.current && preview) scroller.current.scrollTop = preview.scrollTop;
    }, [preview, scroller]);

    return createElement('div', { 'data-content': '', ref: preview?.setContent }, createElement('p', null, 'a card'));
}

vi.mock('@/components/documents/FolderPreview', () => ({ FolderPreview: StandInPage }));
vi.mock('@/components/documents/library/DashboardPreview', () => ({ DashboardPreview: StandInPage }));

const geometry = { clip: { left: 0, top: 0, width: 300, height: 200 }, box: { top: 0, width: 300, height: 200 } };

afterEach(() => {
    hidePreview();
    document.body.innerHTML = '';
});

describe('DivePreview freeze', () => {
    it('swaps the drawn tree for a copy that keeps what it showed, scroll place included, and takes the tree down', async () => {
        const view = mount(createElement(DivePreview));

        await settle(0);

        const drawn = showPreview({ kind: 'folder', sectionId: null, filter: 'all', scrollTop: 120 }, geometry);

        expect(drawn).not.toBeNull();

        const before = document.querySelector('[data-dive-preview]');
        const copy = freezePreview();
        const after = document.querySelectorAll('[data-dive-preview]');

        expect(copy).not.toBeNull();
        expect(copy).not.toBe(drawn);
        expect(copy?.textContent).toBe('a card');
        expect(copy?.isConnected).toBe(true);
        expect(drawn?.isConnected).toBe(false);
        // One preview box in the document, a different one from before, inert and out of the accessibility tree, scrolled where the first was.
        expect(after).toHaveLength(1);
        expect(after[0]).not.toBe(before);
        expect(after[0]?.hasAttribute('inert')).toBe(true);
        expect(after[0]?.getAttribute('aria-hidden')).toBe('true');
        expect((after[0]?.firstElementChild as HTMLElement).scrollTop).toBe(120);

        hidePreview();

        expect(document.querySelectorAll('[data-dive-preview]')).toHaveLength(0);
        view.unmount();
    });

    it('has nothing to swap when no preview is drawn', async () => {
        const view = mount(createElement(DivePreview));

        await settle(0);

        expect(freezePreview()).toBeNull();
        view.unmount();
    });
});
