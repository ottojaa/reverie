import { describe, expect, it } from 'vitest';
import { sourceKey, type StepSource } from './sources.js';

describe('sourceKey', () => {
    const folder: StepSource = { kind: 'documents', options: { folderId: 'f1', kind: 'image', limit: 100 } };

    it('is the same for the same list built twice', () => {
        const again: StepSource = { kind: 'documents', options: { folderId: 'f1', kind: 'image', limit: 100 } };

        expect(sourceKey(again)).toBe(sourceKey(folder));
    });

    it('tells apart lists that show different items', () => {
        const keys = [
            sourceKey(folder),
            sourceKey({ kind: 'documents', options: { folderId: 'f1', kind: 'video', limit: 100 } }),
            sourceKey({ kind: 'documents', options: { folderId: 'f2', kind: 'image', limit: 100 } }),
            sourceKey({ kind: 'search', params: { q: 'cat', limit: 24 } }),
            sourceKey({ kind: 'ids', ids: ['a', 'b'] }),
            sourceKey({ kind: 'ids', ids: ['b', 'a'] }),
        ];

        expect(new Set(keys).size).toBe(keys.length);
    });

    it('survives a trip through history state', () => {
        const stored = JSON.parse(JSON.stringify({ stepFrom: { source: folder, entry: 'k', opened: 'd' } }));

        expect(sourceKey(stored.stepFrom.source)).toBe(sourceKey(folder));
    });
});
