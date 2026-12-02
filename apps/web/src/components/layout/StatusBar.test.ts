// @vitest-environment jsdom
import { createElement } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '../../testing/render';
import { StatusBar } from './StatusBar';

const state = vi.hoisted(() => ({ ids: [] as string[], sizes: [] as number[], viewCount: null as number | null, source: 'selection' }));

vi.mock('@/lib/useSelectedDocuments', () => ({
    useSelectedDocuments: () => ({
        ids: state.ids,
        documents: state.sizes.map((size_bytes) => ({ size_bytes })),
        source: state.source,
        isLoading: false,
        missingIds: [],
    }),
}));
vi.mock('@/lib/selection', () => ({ useSelection: () => ({ clear: () => {} }) }));
vi.mock('@/lib/viewCount', () => ({ useViewCount: () => state.viewCount }));
vi.mock('@/components/upload/UploadStatus', () => ({ UploadStatus: () => null }));

let view: ReturnType<typeof mount>;

function show(ids: string[], sizes: number[], viewCount: number | null) {
    Object.assign(state, { ids, sizes, viewCount });
    view = mount(createElement(StatusBar));

    return document.body.textContent;
}

afterEach(() => {
    view.unmount();
    state.source = 'selection';
});

describe('StatusBar', () => {
    it('says nothing when nothing is selected', () => {
        expect(show([], [], 61)).toBe('');
    });

    it('counts the selection out of what the page lists, with its size', () => {
        expect(show(['a', 'b', 'c'], [1_000_000, 2_000_000, 3_000_000], 61)).toBe('3 of 61 selected · 6.0 MB');
    });

    it('drops "of M" on a page that lists no count', () => {
        expect(show(['a'], [500], null)).toBe('1 selected · 500 B');
    });

    it('leaves the size out while the selected documents load', () => {
        expect(show(['a', 'b'], [], 10)).toBe('2 of 10 selected');
    });

    it('says "Viewing" on the viewer route, with no count to clear', () => {
        state.source = 'viewer';

        expect(show(['a'], [2_700], 61)).toBe('Viewing · 2.7 KB');
    });
});
