import type { FolderWithChildren } from '@reverie/shared';
import { describe, expect, it } from 'vitest';
import { toToolbarTrail } from './toolbarTrail';

function folder(id: string, name: string, children: FolderWithChildren[] = []): FolderWithChildren {
    return { id, name, children } as FolderWithChildren;
}

const tree = [folder('a', 'Trips', [folder('b', 'Lapland')])];

describe('toToolbarTrail', () => {
    it('is just Library on the library page', () => {
        expect(toToolbarTrail({ pathname: '/browse', sectionId: undefined, kind: undefined, tree })).toEqual([{ label: 'Library', target: 'none' }]);
    });

    it('adds the kind on a kind view, with Library linking back', () => {
        expect(toToolbarTrail({ pathname: '/browse', sectionId: undefined, kind: 'image', tree })).toEqual([
            { label: 'Library', target: 'library' },
            { label: 'Photos', target: 'none' },
        ]);
    });

    it('lists every folder from the top, linking all but the current one', () => {
        expect(toToolbarTrail({ pathname: '/browse/b', sectionId: 'b', kind: undefined, tree })).toEqual([
            { label: 'Library', target: 'library' },
            { label: 'Trips', target: 'folder', id: 'a' },
            { label: 'Lapland', target: 'none' },
        ]);
    });

    it('is only Library while the folder tree has not loaded', () => {
        expect(toToolbarTrail({ pathname: '/browse/b', sectionId: 'b', kind: undefined, tree: [] })).toEqual([{ label: 'Library', target: 'none' }]);
    });

    it.each([
        ['/search', 'Search'],
        ['/trash', 'Trash'],
        ['/duplicates', 'Duplicates'],
        ['/agent', 'Assistant'],
        ['/settings', 'Settings'],
        ['/admin/users', 'Users'],
        ['/admin/settings', 'Server settings'],
        ['/document/123', 'Document'],
    ])('names the page at %s', (pathname, title) => {
        expect(toToolbarTrail({ pathname, sectionId: undefined, kind: undefined, tree })).toEqual([{ label: title, target: 'none' }]);
    });

    it('is empty for a page it does not know', () => {
        expect(toToolbarTrail({ pathname: '/somewhere', sectionId: undefined, kind: undefined, tree })).toEqual([]);
    });
});
