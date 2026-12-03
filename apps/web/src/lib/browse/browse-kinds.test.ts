import { describe, expect, it } from 'vitest';
import { emptyKindMessage, filesHeading, kindSubtitle, kindTitle, parseBrowseSearch, toBrowseKind, toKindSearch } from './browse-kinds';

describe('parseBrowseSearch', () => {
    it('keeps each kind', () => {
        expect(parseBrowseSearch({ kind: 'image' })).toEqual({ kind: 'image' });
        expect(parseBrowseSearch({ kind: 'video' })).toEqual({ kind: 'video' });
        expect(parseBrowseSearch({ kind: 'file' })).toEqual({ kind: 'file' });
    });

    it('opens the dashboard for no kind or one that is not a kind', () => {
        expect(parseBrowseSearch({})).toEqual({});
        expect(parseBrowseSearch({ kind: 'photos' })).toEqual({});
        // Present and undefined, not left out: the router merges the raw search of the parent under a validated one.
        expect(parseBrowseSearch({ kind: 'photos' })).toHaveProperty('kind', undefined);
        expect(parseBrowseSearch({ kind: ['image'] })).toEqual({});
        expect(parseBrowseSearch({ kind: 3 })).toEqual({});
        expect(parseBrowseSearch({ kind: '' })).toEqual({});
    });

    it("reads all, the library page's All", () => {
        expect(parseBrowseSearch({ kind: 'all' })).toEqual({ kind: 'all' });
        expect(parseBrowseSearch({ kind: 'ALL' })).toEqual({});
    });

    it('drops everything but the kind', () => {
        expect(parseBrowseSearch({ kind: 'file', q: 'x' })).toEqual({ kind: 'file' });
    });
});

describe('kindTitle', () => {
    it('names the kind the way the dashboard cards do', () => {
        expect(['image', 'video', 'file'].map((kind) => kindTitle(kind as 'image'))).toEqual(['Photos', 'Videos', 'Files']);
    });
});

describe('kindSubtitle', () => {
    it('names what the view lists, with its total and where it is counted', () => {
        expect(kindSubtitle('image', 38, 'My Files')).toBe('38 photos · My Files');
        expect(kindSubtitle('video', 24, 'Holidays')).toBe('24 videos · Holidays');
        expect(kindSubtitle('file', 58, 'My Files')).toBe('58 files · My Files');
    });

    it('uses the singular for one', () => {
        expect(kindSubtitle('image', 1, 'My Files')).toBe('1 photo · My Files');
        expect(kindSubtitle('video', 1, 'My Files')).toBe('1 video · My Files');
        expect(kindSubtitle('file', 1, 'My Files')).toBe('1 file · My Files');
    });
});

describe('emptyKindMessage', () => {
    it('says where there is nothing of the kind', () => {
        expect(emptyKindMessage('video', false)).toBe('No videos yet');
        expect(emptyKindMessage('image', true)).toBe('No photos in this folder yet');
    });
});

describe('toBrowseKind', () => {
    it('reads no kind as All, so an old link without a filter shows everything', () => {
        expect(toBrowseKind(undefined)).toBe('all');
        expect(toBrowseKind('all')).toBe('all');
        expect(toBrowseKind('video')).toBe('video');
    });
});

describe('toKindSearch', () => {
    it('sets a kind in a folder or the library', () => {
        expect(toKindSearch('image', false)).toEqual({ kind: 'image' });
        expect(toKindSearch('file', true)).toEqual({ kind: 'file' });
    });

    it('leaves All out in a folder, so its address stays what it always was', () => {
        expect(toKindSearch('all', false)).toEqual({});
    });

    it('keeps All in the library, where no kind at all is the dashboard', () => {
        expect(toKindSearch('all', true)).toEqual({ kind: 'all' });
    });
});

describe('kindTitle and filesHeading', () => {
    it('names the filters', () => {
        expect(kindTitle('all')).toBe('All');
    });

    it('heads the files with Files while everything is shown, and the kind otherwise', () => {
        expect(filesHeading('all')).toBe('Files');
        expect(filesHeading('image')).toBe('Photos');
        expect(filesHeading('video')).toBe('Videos');
        expect(filesHeading('file')).toBe('Files');
    });
});
