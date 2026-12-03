import type { FolderPreviewPicture } from '@reverie/shared';
import { describe, expect, it } from 'vitest';
import { isPreviewable, toTileView } from './tile-view';

const picture = (id: string): FolderPreviewPicture => ({ document_id: id, thumbnail_blurhash: null, thumbnail_url: `/t/${id}` });
const plain = { lock_id: null };

describe('toTileView', () => {
    it('is a padlock for a private folder, locked or open, whatever it was told about its pictures', () => {
        expect(toTileView({ lock_id: 'lock' }, undefined)).toBe('padlock');
        expect(toTileView({ lock_id: 'lock' }, [picture('a')])).toBe('padlock');
    });

    it('is a padlock for a folder inside a private one, whose lock_id names the folder above', () => {
        expect(toTileView({ lock_id: 'outer' }, [])).toBe('padlock');
    });

    it('waits while the pictures have not come', () => {
        expect(toTileView(plain, undefined)).toBe('loading');
    });

    it('shows the pictures once they have', () => {
        expect(toTileView(plain, [picture('a'), picture('b')])).toBe('pictures');
    });

    it('shows the folder icon for a folder with no pictures, or one whose request failed', () => {
        expect(toTileView(plain, [])).toBe('folder');
    });
});

describe('isPreviewable', () => {
    it('asks about a plain folder only, so a private folder is never sent to the server', () => {
        expect(isPreviewable(plain)).toBe(true);
        expect(isPreviewable({ lock_id: 'lock' })).toBe(false);
    });
});
