// @vitest-environment jsdom
import { SelectionProvider, useSelection } from '@/lib/selection';
import type { Document } from '@reverie/shared';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { mount, press } from '../../testing/render';
import { BrowseFrame } from './BrowseFrame';

let view: ReturnType<typeof mount>;

function Count() {
    return createElement('output', null, String(useSelection().selectedIds.size));
}

function SelectOne() {
    const { select } = useSelection();

    return createElement('button', { 'data-document-card': '', onClick: () => select('a') }, 'card');
}

function mountFrame() {
    view = mount(
        createElement(
            SelectionProvider,
            null,
            createElement('button', null, 'toolbar'),
            createElement(
                'main',
                { id: 'main-scroll-area' },
                createElement(BrowseFrame, { documents: [] as Document[] }, createElement(SelectOne), createElement('button', null, 'empty space')),
            ),
            createElement(Count),
        ),
    );
}

const selected = () => document.querySelector('output')!.textContent;
const button = (label: string) => Array.from(document.querySelectorAll('button')).find((b) => b.textContent === label);

afterEach(() => view.unmount());

describe('BrowseFrame click on empty space', () => {
    it('clears the selection on a click in the content that is on no document', async () => {
        mountFrame();
        await press(document.querySelector('[data-document-card]'));
        expect(selected()).toBe('1');

        await press(button('empty space'));

        expect(selected()).toBe('0');
    });

    it('keeps the selection on a click on a document', async () => {
        mountFrame();
        await press(document.querySelector('[data-document-card]'));

        await press(document.querySelector('[data-document-card]'));

        expect(selected()).toBe('1');
    });

    it('keeps the selection on a click outside the content, such as the toolbar or a dialog', async () => {
        mountFrame();
        await press(document.querySelector('[data-document-card]'));

        await press(button('toolbar'));

        expect(selected()).toBe('1');
    });
});
