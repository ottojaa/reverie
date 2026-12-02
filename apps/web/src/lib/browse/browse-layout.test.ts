import { describe, expect, it } from 'vitest';
import type { DocumentKind } from '@reverie/shared';
import { BROWSE_LAYOUT_STORAGE_KEY, DEFAULT_BROWSE_LAYOUT, hasLayoutChoice, parseBrowseLayout } from './browse-layout';

describe('parseBrowseLayout', () => {
    it('reads each stored layout', () => {
        expect(parseBrowseLayout('"named"')).toBe('named');
        expect(parseBrowseLayout('"cards"')).toBe('cards');
        expect(parseBrowseLayout('"grid"')).toBe('grid');
        expect(parseBrowseLayout('"justified"')).toBe('justified');
    });

    it('falls back to the default, the small tiles with names, for anything else', () => {
        expect(parseBrowseLayout('"mosaic"')).toBe(DEFAULT_BROWSE_LAYOUT);
        expect(parseBrowseLayout('42')).toBe(DEFAULT_BROWSE_LAYOUT);
        expect(parseBrowseLayout('null')).toBe(DEFAULT_BROWSE_LAYOUT);
        expect(parseBrowseLayout('not json')).toBe(DEFAULT_BROWSE_LAYOUT);
        expect(parseBrowseLayout('')).toBe(DEFAULT_BROWSE_LAYOUT);
    });
});

describe('DEFAULT_BROWSE_LAYOUT', () => {
    it('is the small tiles with names, and a layout picked later is still read', () => {
        expect(DEFAULT_BROWSE_LAYOUT).toBe('named');
        expect(parseBrowseLayout('"cards"')).toBe('cards');
    });

    it('is stored under v2, so a value from the old Cards default is not read', () => {
        expect(BROWSE_LAYOUT_STORAGE_KEY).toBe('reverie:browse-layout:v2');
    });
});

describe('hasLayoutChoice', () => {
    it('is offered on Photos and Videos only', () => {
        expect(['image', 'video', 'file'].map((kind) => hasLayoutChoice(kind as DocumentKind))).toEqual([true, true, false]);
    });
});
