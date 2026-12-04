import type { Favourite } from '@reverie/shared';
import { describe, expect, it } from 'vitest';
import { applyFavouriteChange, isStub, pickChanges, runLimited, toFavouriteKey, toKeySet } from './cache.js';

const NOW = new Date('2026-12-02T10:00:00.000Z');

function make(type: 'folder' | 'document', id: string, over: Partial<Favourite> = {}): Favourite {
    return {
        type,
        id,
        starred_at: '2026-12-01T10:00:00.000Z',
        private: false,
        locked: false,
        lock_id: null,
        location: null,
        folder: null,
        document: null,
        ...over,
    };
}

describe('favourites cache', () => {
    it('adds a stub in front, for every target', () => {
        const next = applyFavouriteChange(
            [make('document', 'a')],
            [
                { type: 'document', id: 'b' },
                { type: 'folder', id: 'f' },
            ],
            true,
            NOW,
        );

        expect(next.map((item) => toFavouriteKey(item.type, item.id))).toEqual(['document:b', 'folder:f', 'document:a']);
        expect(next[0]).toMatchObject({ starred_at: NOW.toISOString(), private: false, folder: null, document: null });
    });

    it('does not duplicate an item that is already starred', () => {
        const items = [make('document', 'a')];

        expect(applyFavouriteChange(items, [{ type: 'document', id: 'a' }], true, NOW)).toEqual(items);
    });

    it('removes only the named type and id', () => {
        const items = [make('document', 'x'), make('folder', 'x'), make('document', 'y')];

        expect(applyFavouriteChange(items, [{ type: 'document', id: 'x' }], false).map((item) => toFavouriteKey(item.type, item.id))).toEqual([
            'folder:x',
            'document:y',
        ]);
    });

    it('leaves the input untouched, so the snapshot taken before an edit still restores it', () => {
        const items = [make('document', 'a')];
        const snapshot = [...items];

        applyFavouriteChange(items, [{ type: 'document', id: 'b' }], true, NOW);
        applyFavouriteChange(items, [{ type: 'document', id: 'a' }], false);

        expect(items).toEqual(snapshot);
    });

    it('picks only the targets whose state changes, once each', () => {
        const items = [make('document', 'a')];
        const targets = [
            { type: 'document', id: 'a' },
            { type: 'document', id: 'b' },
            { type: 'document', id: 'b' },
        ] as const;

        expect(pickChanges(items, targets, true)).toEqual([{ type: 'document', id: 'b' }]);
        expect(pickChanges(items, targets, false)).toEqual([{ type: 'document', id: 'a' }]);
    });

    it('tells a stub from a private item, which also has no payload', () => {
        expect(isStub(make('document', 'a'))).toBe(true);
        expect(isStub(make('document', 'a', { private: true, locked: true, lock_id: 'l' }))).toBe(false);
    });

    it('builds the key set from the list', () => {
        expect(toKeySet([make('document', 'a'), make('folder', 'f')])).toEqual(new Set(['document:a', 'folder:f']));
    });

    it('runs at most `limit` tasks at once and reports each failure', async () => {
        let running = 0;
        let peak = 0;
        const results = await runLimited([1, 2, 3, 4, 5, 6, 7], 3, async (n) => {
            running++;
            peak = Math.max(peak, running);
            // Yielding one turn is enough for every started task to be running at the same moment; no time is involved.
            await Promise.resolve();
            running--;

            if (n === 4) throw new Error('boom');
        });

        expect(peak).toBe(3);
        expect(results.map((result) => result.status)).toEqual(['fulfilled', 'fulfilled', 'fulfilled', 'rejected', 'fulfilled', 'fulfilled', 'fulfilled']);
    });
});
