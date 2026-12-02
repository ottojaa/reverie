// @vitest-environment jsdom
import { Download } from 'lucide-react';
import { createElement } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { mount } from '../../testing/render';
import { ActionRow } from './ActionRow';

let view: ReturnType<typeof mount>;

afterEach(() => view.unmount());

describe('ActionRow', () => {
    it('shows the key on the right of the name only when it is given one', () => {
        view = mount(createElement(ActionRow, { icon: Download, label: 'Download', onClick: () => {}, shortcut: '⌘D' }));
        const row = document.querySelector('button')!;

        expect(row.textContent).toBe('Download⌘D');
        expect(row.querySelector('kbd')?.className).toContain('ml-auto');
        view.unmount();

        view = mount(createElement(ActionRow, { icon: Download, label: 'Download', onClick: () => {} }));

        expect(document.querySelector('kbd')).toBeNull();
    });
});
