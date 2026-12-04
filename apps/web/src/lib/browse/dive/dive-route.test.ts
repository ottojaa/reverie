import type { FolderWithChildren } from '@reverie/shared';
import { describe, expect, it } from 'vitest';
import { isBackToDivePage, isDivedFrom, toKeptSearch, toUpTarget } from './dive-route.js';

const folder = (parent_id: string | null) => ({ id: 'f', parent_id }) as unknown as FolderWithChildren;

describe('toUpTarget', () => {
    it('is the parent folder, keeping the filter', () => {
        expect(toUpTarget(folder('p'), 'image')).toEqual({ folderId: 'p', search: { kind: 'image' } });
        expect(toUpTarget(folder('p'), 'all')).toEqual({ folderId: 'p', search: {} });
    });

    it('is the library from a top-level folder: ?kind= with a filter on, plain without', () => {
        expect(toUpTarget(folder(null), 'video')).toEqual({ folderId: null, search: { kind: 'video' } });
        expect(toUpTarget(folder(null), 'all')).toEqual({ folderId: null, search: {} });
    });

    it('is nothing at the library', () => {
        expect(toUpTarget(null, 'all')).toBeNull();
    });
});

describe('toKeptSearch', () => {
    it('has no kind for All', () => {
        expect(toKeptSearch('all')).toEqual({});
        expect(toKeptSearch('file')).toEqual({ kind: 'file' });
    });
});

describe('isDivedFrom', () => {
    it('needs the dive and the same filter', () => {
        expect(isDivedFrom({ diveFrom: { kind: 'image' } }, 'image')).toBe(true);
        expect(isDivedFrom({ diveFrom: { kind: 'image' } }, 'all')).toBe(false);
        expect(isDivedFrom({}, 'all')).toBe(false);
    });
});

describe('isBackToDivePage', () => {
    it('is a move to the entry before one that was opened by a dive', () => {
        expect(isBackToDivePage({ __TSR_index: 4, diveFrom: { kind: 'all' } }, { __TSR_index: 3 })).toBe(true);
    });

    it('is not a move forward, a jump of several entries, or from an entry nobody dived into', () => {
        expect(isBackToDivePage({ __TSR_index: 4, diveFrom: { kind: 'all' } }, { __TSR_index: 5 })).toBe(false);
        expect(isBackToDivePage({ __TSR_index: 4, diveFrom: { kind: 'all' } }, { __TSR_index: 2 })).toBe(false);
        expect(isBackToDivePage({ __TSR_index: 4 }, { __TSR_index: 3 })).toBe(false);
        expect(isBackToDivePage(undefined, { __TSR_index: 3 })).toBe(false);
    });
});
