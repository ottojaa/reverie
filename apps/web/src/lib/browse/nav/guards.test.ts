// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { ownsArrowKeys } from './guards.js';

afterEach(() => {
    document.body.innerHTML = '';
});

function mount(html: string): Element {
    document.body.innerHTML = html;

    return document.body.firstElementChild!;
}

describe('ownsArrowKeys', () => {
    it('is true for a playing video and for anything inside it', () => {
        expect(ownsArrowKeys(mount('<video></video>'))).toBe(true);
        expect(ownsArrowKeys(mount('<div><video><track /></video></div>').querySelector('track'))).toBe(true);
    });

    it('is true for a scroller that marks itself, such as the PDF viewer', () => {
        const scroller = mount('<div data-owns-arrows><div id="page"></div></div>');

        expect(ownsArrowKeys(scroller.querySelector('#page'))).toBe(true);
    });

    it('is true for the controls arrow keys already move', () => {
        expect(ownsArrowKeys(mount('<div role="slider"></div>'))).toBe(true);
        expect(ownsArrowKeys(mount('<div role="tablist"><button id="t"></button></div>').querySelector('#t'))).toBe(true);
    });

    it('is false for the page around and for non-elements', () => {
        expect(ownsArrowKeys(mount('<div><button>Next</button></div>'))).toBe(false);
        expect(ownsArrowKeys(document.body)).toBe(false);
        expect(ownsArrowKeys(null)).toBe(false);
        expect(ownsArrowKeys(document)).toBe(false);
    });
});
