// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { createAnchoring } from './anchoring.js';
import { PRESET_3_SETTINGS } from './testPreset.js';
import { STYLES } from './styles/index.js';
import { swap } from './styles/swap.js';
import type { DivePages } from './styles/style.js';

const PRESET_3 = PRESET_3_SETTINGS;

/** Gives `element` a box: jsdom does no layout. */
function place(element: Element, left: number, top: number, width: number, height: number): void {
    element.getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) });
}

/** A parent page with the folder's tile showing `count` pictures (documents d0, d1, ...), and a child page that shows `cards` of them. */
function toPages(way: 'in' | 'up', count: number, cards: number, isTileShown = true): DivePages {
    const parent = document.createElement('div');
    const child = document.createElement('div');

    document.body.append(parent, child);

    if (isTileShown) {
        const tile = document.createElement('a');
        const pictures = document.createElement('div');

        tile.setAttribute('data-folder-id', 'f1');
        pictures.setAttribute('data-tile-pictures', '');
        place(tile, 300, 200, 160, 220);
        place(pictures, 300, 200, 160, 120);

        for (let index = 0; index < count; index += 1) {
            const cell = document.createElement('div');

            cell.setAttribute('data-picture-of', `d${index}`);
            place(cell, 300 + index * 40, 200, 40, 60);
            pictures.append(cell);
        }

        tile.append(pictures);
        parent.append(tile);
    }

    for (let index = 0; index < cards; index += 1) {
        const card = document.createElement('div');

        card.setAttribute('data-document-card', '');
        card.setAttribute('data-picture-of', `d${index}`);
        place(card, 250 + index * 220, 150, 200, 150);
        child.append(card);
    }

    // The scroller is missing here, so the area is the document's.
    place(document.documentElement, 0, 0, 1400, 900);

    return way === 'in' ? { way, leaving: parent, arriving: child, folderId: 'f1' } : { way, leaving: child, arriving: parent, folderId: 'f1' };
}

beforeEach(() => {
    document.body.innerHTML = '';
});

describe('the anchored choices of a dive', () => {
    it('flies the tile pictures when every one has a card on the new page', () => {
        const resolve = createAnchoring(STYLES['open']!, PRESET_3);
        const resolved = resolve(toPages('in', 4, 4), false, false);

        expect(resolved.style).toBe(STYLES['open']);
        expect(resolved.facts.flights).toHaveLength(4);
        expect(resolved.pending).toBe(false);
    });

    it('flies none when one has no card: all or nothing', () => {
        const resolve = createAnchoring(STYLES['open']!, PRESET_3);
        const resolved = resolve(toPages('in', 4, 3), false, true);

        expect(resolved.facts.flights).toEqual([]);
        expect(resolved.facts.pictures).not.toBeNull();
        expect(resolved.pending).toBe(false);
    });

    it('flies fewer than four when the tile has fewer, each to its card', () => {
        const resolve = createAnchoring(STYLES['open']!, PRESET_3);

        expect(resolve(toPages('in', 2, 2), false, false).facts.flights).toHaveLength(2);
    });

    it('waits while the new page has drawn none of its cards, and then decides once', () => {
        const pages = toPages('in', 4, 0);
        const resolve = createAnchoring(STYLES['open']!, PRESET_3);

        expect(resolve(pages, false, false).pending).toBe(true);

        for (let index = 0; index < 4; index += 1) {
            const card = document.createElement('div');

            card.setAttribute('data-document-card', '');
            card.setAttribute('data-picture-of', `d${index}`);
            place(card, 250 + index * 220, 150, 200, 150);
            pages.arriving.append(card);
        }

        const resolved = resolve(pages, false, false);

        expect(resolved.facts.flights).toHaveLength(4);
        expect(resolved.pending).toBe(false);

        // A card that goes away later does not turn the decision back: its picture goes on to the box it was flying to.
        const first = resolved.facts.flights[0]!;

        pages.arriving.firstElementChild?.remove();

        const later = resolve(pages, false, false).facts.flights;

        expect(later).toHaveLength(4);
        expect(later[0]?.to).toEqual(first.to);
        expect(later[0]?.target).toBe(first.target);
    });

    it('keeps flying a picture whose card is off screen, to its last box, and moves the others to where their cards now are', () => {
        const pages = toPages('in', 4, 4);
        const resolve = createAnchoring(STYLES['open']!, PRESET_3);
        const first = resolve(pages, false, false).facts.flights;
        const cards = Array.from(pages.arriving.children);

        place(cards[0]!, 5000, 150, 200, 150);
        place(cards[1]!, 260, 160, 200, 150);

        const later = resolve(pages, false, false).facts.flights;

        expect(later.map((flight) => flight.to)).toEqual([first[0]!.to, { left: 260, top: 160, width: 200, height: 150 }, first[2]!.to, first[3]!.to]);
    });

    it("keeps every picture flying when the parent redraws the tile's pictures mid-flight: a missing cell leaves the picture's last box, an empty tile empties nothing", () => {
        const pages = toPages('in', 4, 4);
        const resolve = createAnchoring(STYLES['open']!, PRESET_3);
        const first = resolve(pages, false, false).facts.flights;
        const cells = Array.from(pages.leaving.querySelectorAll('[data-picture-of]'));

        cells[1]?.remove();
        cells[3]?.remove();

        const fewer = resolve(pages, false, false).facts.flights;

        expect(fewer).toHaveLength(4);
        expect(fewer.map((flight) => flight.origin)).toEqual(first.map((flight) => flight.origin));
        expect(fewer.map((flight) => flight.from)).toEqual(first.map((flight) => flight.from));

        cells[0]?.remove();
        cells[2]?.remove();

        const none = resolve(pages, false, false).facts.flights;

        expect(none.map((flight) => flight.to)).toEqual(first.map((flight) => flight.to));
        expect(none.map((flight) => flight.clone)).toEqual(first.map((flight) => flight.clone));
    });

    const TAKEN_APART: Array<[string, (pages: DivePages) => void]> = [
        ['its cells are gone', (pages) => pages.leaving.querySelectorAll('[data-picture-of]').forEach((cell) => cell.remove())],
        ['its cards are gone', (pages) => pages.arriving.replaceChildren()],
        ['its tile is gone (not found, or scrolled off the page)', (pages) => pages.leaving.replaceChildren()],
        [
            'everything is gone',
            (pages) => {
                pages.leaving.replaceChildren();
                pages.arriving.replaceChildren();
            },
        ],
    ];

    it.each(TAKEN_APART)('keeps one flight per picture, each as it was, once they fly and the page is taken apart: %s', (_, takeApart) => {
        const pages = toPages('in', 4, 4);
        const resolve = createAnchoring(STYLES['open']!, PRESET_3);
        const first = resolve(pages, false, false);

        expect(first.facts.flights).toHaveLength(4);

        takeApart(pages);

        const later = resolve(pages, true, false);

        expect(later.style).toBe(first.style);
        expect(later.pending).toBe(false);
        expect(later.facts.pictures).toBe(first.facts.pictures);
        expect(later.facts.tile?.picture).toEqual(first.facts.tile?.picture);
        expect(later.facts.flights).toEqual(first.facts.flights);
        expect(resolve(pages, true, true).facts.flights).toEqual(first.facts.flights);
    });

    it('does not start flying pictures that are missing a card when the choice is made: all or nothing, once', () => {
        const pages = toPages('in', 4, 3);
        const resolve = createAnchoring(STYLES['open']!, PRESET_3);

        expect(resolve(pages, false, true).facts.flights).toEqual([]);
        expect(resolve(pages, false, false).facts.flights).toEqual([]);
    });

    it('does not fly when the setting says the pictures fade, and does not wait for cards', () => {
        const resolve = createAnchoring(STYLES['open']!, { ...PRESET_3, pics: 'fade' });
        const resolved = resolve(toPages('in', 4, 0), false, false);

        expect(resolved.facts.flights).toEqual([]);
        expect(resolved.pending).toBe(false);
    });

    it('plays swap with no tile on screen, and says so without waiting for ever', () => {
        const resolve = createAnchoring(STYLES['grow']!, PRESET_3);
        const resolved = resolve(toPages('in', 4, 4, false), false, false);

        expect(resolved.style).toBe(swap);
        expect(resolved.facts.tile).toBeNull();
    });

    it('keeps swap for a dive that has moved before the tile could be looked at', () => {
        const resolve = createAnchoring(STYLES['grow']!, PRESET_3);

        expect(resolve(toPages('in', 4, 4), true, false).style).toBe(swap);
    });

    it('keeps the style it chose: a dive that began as grow does not turn into swap when the tile later scrolls away', () => {
        const pages = toPages('in', 4, 4);
        const resolve = createAnchoring(STYLES['grow']!, PRESET_3);

        expect(resolve(pages, false, false).style).toBe(STYLES['grow']);
        pages.leaving.innerHTML = '';
        expect(resolve(pages, true, false).style).toBe(STYLES['grow']);
    });

    it('gives a private folder (a tile with no pictures) no pictures at all', () => {
        const pages = toPages('in', 0, 4);
        const resolved = createAnchoring(STYLES['open']!, PRESET_3)(pages, false, true);

        expect(resolved.facts.pictures).toBeNull();
        expect(resolved.facts.flights).toEqual([]);
    });

    it('makes the stage and the copies once, however often it looks', () => {
        const pages = toPages('in', 4, 4);
        const resolve = createAnchoring(STYLES['open']!, PRESET_3);
        const first = resolve(pages, false, false);

        expect(resolve(pages, false, false).facts.pictures).toBe(first.facts.pictures);
    });
});
