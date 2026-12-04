// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { findScroller, freezePage, SCROLLER_ID, visibleCentre } from './freeze.js';

/** A rect as jsdom never lays one out: the tests say where things are. */
function place(element: Element, rect: { left?: number; top: number; bottom?: number; height?: number }): void {
    const { left = 0, top, height = 0, bottom = top + height } = rect;

    element.getBoundingClientRect = () => ({ left, top, bottom, right: left + 100, width: 100, height: bottom - top, x: left, y: top, toJSON: () => ({}) });
}

let scroller: HTMLElement;
let host: HTMLElement;
let header: HTMLElement;
let content: HTMLElement;

beforeEach(() => {
    scroller = document.createElement('div');
    scroller.id = SCROLLER_ID;
    Object.defineProperty(scroller, 'clientWidth', { configurable: true, value: 800 });
    Object.defineProperty(scroller, 'clientHeight', { configurable: true, value: 600 });
    place(scroller, { top: 50, height: 600 });

    host = document.createElement('div');
    header = document.createElement('div');
    header.dataset.pageHeader = '';
    header.innerHTML = '<h1 id="title">Trip</h1>';
    content = document.createElement('div');
    content.innerHTML = '<section id="tiles">tiles</section>';
    host.append(header, content);
    scroller.append(host);
    document.body.append(scroller);
});

afterEach(() => document.body.replaceChildren());

describe('freezePage keeps the page header out of the copy', () => {
    it('copies only the content, with no ids and no header', () => {
        place(header, { top: 70, bottom: 140 });
        place(content, { top: 140, height: 400 });

        const ghost = freezePage(content, scroller);
        const copy = document.querySelector('[data-dive-ghost]');

        expect(copy?.textContent).toBe('tiles');
        expect(copy?.querySelector('[data-page-header]')).toBeNull();
        expect(copy?.querySelector('[id]')).toBeNull();

        ghost.remove();

        expect(document.querySelector('[data-dive-ghost]')).toBeNull();
    });

    it('clips the animated box to the area under a header that is on screen, and keeps the box the size of the visible area', () => {
        place(header, { top: 70, bottom: 140 });
        place(content, { top: 140, height: 400 });

        const { box } = freezePage(content, scroller);
        const clip = box.parentElement as HTMLElement;

        expect(clip.style.top).toBe('140px');
        expect(clip.style.height).toBe('510px');
        // The box is still the whole visible area (so what it grows around is its centre), drawn from above the clip.
        expect(box.style.top).toBe('-90px');
        expect(box.style.height).toBe('600px');
    });

    it('covers the whole visible area when the header has scrolled out of view', () => {
        place(header, { top: -300, bottom: -230 });
        place(content, { top: -230, height: 900 });

        const { box } = freezePage(content, scroller);
        const clip = box.parentElement as HTMLElement;

        expect(clip.style.top).toBe('50px');
        expect(clip.style.height).toBe('600px');
        expect(box.style.top).toBe('0px');
    });
});

describe('the clip follows the header of the page that has arrived', () => {
    it('moves down for a taller new header and back up for one scrolled out of view, with the box where it was', () => {
        place(header, { top: 70, bottom: 140 });
        place(content, { top: 140, height: 400 });

        const ghost = freezePage(content, scroller);
        const clip = ghost.box.parentElement as HTMLElement;

        place(header, { top: 70, bottom: 220 });
        ghost.reclip(content);

        expect(clip.style.top).toBe('220px');
        expect(clip.style.height).toBe('430px');
        expect(ghost.box.style.top).toBe('-170px');

        place(header, { top: -200, bottom: -100 });
        ghost.reclip(content);

        expect(clip.style.top).toBe('50px');
        expect(ghost.box.style.top).toBe('0px');
    });
});

describe('visibleCentre', () => {
    it('is the middle of what the scroller shows, in the content element’s own coordinates', () => {
        place(host, { left: 200, top: 100 });
        place(content, { left: 200, top: 100 });

        expect(visibleCentre(content, scroller)).toEqual({ x: 400 - 200, y: 350 - 100 });
        expect(findScroller()).toBe(scroller);
    });
});
