import { describe, expect, it } from 'vitest';
import type { BrowseKind } from './browse-kinds';
import { BROWSE_LAYOUTS } from './browse-layout';
import { layoutsFor, shownLayout, TOUCH_LAYOUTS, toDocumentKind, touchLayout } from './folder-layout';

describe('layoutsFor', () => {
    it('offers Cards and List on every filter', () => {
        for (const kind of ['all', 'image', 'video', 'file'] as const) expect(layoutsFor(kind)).toEqual(expect.arrayContaining(['cards', 'list']));
    });

    it('offers Justified on Photos only, and Grid on none', () => {
        expect(layoutsFor('image')).toEqual(['cards', 'list', 'justified']);
        expect((['all', 'video', 'file'] as const).map((kind) => layoutsFor(kind).includes('justified'))).toEqual([false, false, false]);
        expect(
            BROWSE_LAYOUTS.some(
                ({ layout }) => layout === 'grid' && (['all', 'image', 'video', 'file'] as const).some((kind) => layoutsFor(kind).includes(layout)),
            ),
        ).toBe(false);
    });
});

describe('shownLayout', () => {
    it('shows the stored layout when the filter offers it', () => {
        expect(shownLayout('list', 'all')).toBe('list');
        expect(shownLayout('justified', 'image')).toBe('justified');
        expect(shownLayout('cards', 'file')).toBe('cards');
    });

    it('shows Cards for a stored Justified off Photos, so a click on Videos does not leave a layout with nothing pressed', () => {
        for (const kind of ['all', 'video', 'file'] as const) expect(shownLayout('justified', kind)).toBe('cards');
    });

    it('shows Cards for a stored Grid, which the desktop page has none of', () => {
        for (const kind of ['all', 'image', 'video', 'file'] as const) expect(shownLayout('grid', kind)).toBe('cards');
    });

    it('is always one the filter offers', () => {
        const kinds: BrowseKind[] = ['all', 'image', 'video', 'file'];

        for (const { layout } of BROWSE_LAYOUTS) for (const kind of kinds) expect(layoutsFor(kind)).toContain(shownLayout(layout, kind));
    });
});

describe('touchLayout', () => {
    it('keeps what a touch screen offers, Grid included', () => {
        expect(TOUCH_LAYOUTS).toEqual(['cards', 'grid', 'justified']);

        for (const layout of TOUCH_LAYOUTS) expect(touchLayout(layout)).toBe(layout);
    });

    it("shows Cards for the desktop page's List", () => {
        expect(touchLayout('list')).toBe('cards');
    });
});

describe('toDocumentKind', () => {
    it('asks the server for no kind when All is chosen', () => {
        expect([toDocumentKind('all'), toDocumentKind('image'), toDocumentKind('video'), toDocumentKind('file')]).toEqual([
            undefined,
            'image',
            'video',
            'file',
        ]);
    });
});
