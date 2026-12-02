import { describe, expect, it } from 'vitest';
import { BROWSE_LAYOUT_STORAGE_KEY, DEFAULT_BROWSE_LAYOUT, FILES_LAYOUT_STORAGE_KEY, layoutsFor, parseBrowseLayout, parseFilesLayout } from './browse-layout';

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

describe('layoutsFor', () => {
    it('offers Files the table on top of the layouts Photos and Videos have', () => {
        const names = (kind: 'image' | 'video' | 'file') => layoutsFor(kind).map((entry) => entry.layout);

        expect(names('image')).toEqual(['named', 'cards', 'grid', 'justified']);
        expect(names('video')).toEqual(names('image'));
        expect(names('file')).toEqual(['named', 'cards', 'grid', 'justified', 'table']);
    });
});

describe('parseFilesLayout', () => {
    it('reads the table and every other layout, and falls back to the small tiles for anything else', () => {
        expect(parseFilesLayout('"table"')).toBe('table');
        expect(parseFilesLayout('"grid"')).toBe('grid');
        expect(parseFilesLayout('"list"')).toBe(DEFAULT_BROWSE_LAYOUT);
        expect(parseFilesLayout('not json')).toBe(DEFAULT_BROWSE_LAYOUT);
    });

    it('is never read for Photos: the table is not a Photos layout, and Files are stored apart', () => {
        expect(parseBrowseLayout('"table"')).toBe(DEFAULT_BROWSE_LAYOUT);
        expect(FILES_LAYOUT_STORAGE_KEY).not.toBe(BROWSE_LAYOUT_STORAGE_KEY);
    });
});
