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
            createElement(
                BrowseFrame,
                { documents: [] as Document[] },
                createElement(SelectOne),
                createElement('button', { 'data-keep-selection': '' }, 'pane action'),
                createElement('button', null, 'elsewhere'),
                createElement(Count),
            ),
        ),
    );
}

const selected = () => document.querySelector('output')!.textContent;

afterEach(() => view.unmount());

describe('BrowseFrame click outside', () => {
    it('clears the selection on a click elsewhere', async () => {
        mountFrame();
        await press(document.querySelector('[data-document-card]'));
        expect(selected()).toBe('1');

        await press(Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'elsewhere'));

        expect(selected()).toBe('0');
    });

    it('keeps the selection on a click in a control marked data-keep-selection', async () => {
        mountFrame();
        await press(document.querySelector('[data-document-card]'));

        await press(Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'pane action'));

        expect(selected()).toBe('1');
    });
});
