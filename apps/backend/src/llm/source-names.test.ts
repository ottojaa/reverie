import { describe, expect, it } from 'vitest';
import { toCanonicalNames, toSourceKey, toSourceName, withAppOrSource } from './source-names.js';

describe('source names', () => {
    it.each([
        ['Google Photos app', 'Google Photos'],
        ['Google Photos Application', 'Google Photos'],
        ['Google Photos (app)', 'Google Photos'],
        ['Files app app', 'Files'],
        ['WhatsApp', 'WhatsApp'],
        ['App Store', 'App Store'],
        ['App', 'App'],
        ['A very long window title that is not an app name at all', null],
    ])('cleans %s to %s', (raw, name) => {
        expect(toSourceName(raw)).toBe(name);
    });

    it('treats spellings of one source as equal, and different apps as different', () => {
        expect(new Set(['Google Photos', 'google photos', 'Google-Photos', 'GooglePhotos app'].map(toSourceKey)).size).toBe(1);
        expect(new Set(['Google Photos', 'Google Drive', 'Google', 'Files', 'My Files', 'File manager'].map(toSourceKey)).size).toBe(6);
    });

    it('picks the most used spelling of a source, the shorter on a tie, and lists the most used source first', () => {
        const names = toCanonicalNames([
            { name: 'Slack', count: 2 },
            { name: 'Google Photos app', count: 3 },
            { name: 'google photos', count: 2 },
            { name: 'Google Photos', count: 1 },
            { name: 'Git Hub', count: 1 },
            { name: 'GitHub', count: 1 },
        ]);

        expect([...names.values()]).toEqual(['Google Photos', 'Slack', 'GitHub']);
    });

    it('files a paper issuer once: the organization entity takes the spelling and no product is added', () => {
        const { entities, tags } = withAppOrSource('Nordea', [{ type: 'organization', canonical_name: 'NORDEA', raw_text: 'NORDEA' }], ['nordea', 'statement']);

        expect(entities).toEqual([{ type: 'organization', canonical_name: 'Nordea', raw_text: 'NORDEA' }]);
        expect(tags).toEqual(['Nordea', 'statement']);
    });

    it('leaves an entity of another type alone, even under the same name', () => {
        const person = { type: 'person' as const, canonical_name: 'slack', raw_text: 'slack' };

        expect(withAppOrSource('Slack', [person], []).entities).toEqual([person, { type: 'product', canonical_name: 'Slack', raw_text: 'Slack' }]);
    });
});
