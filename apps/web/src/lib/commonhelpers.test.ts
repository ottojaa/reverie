import { describe, expect, it } from 'vitest';
import { API_BASE } from './api/client';
import { buildFileUrl } from './commonhelpers';

describe('buildFileUrl', () => {
    // A folder tile's pictures come back as relative signed URLs; loaded as-is they would resolve against the web app's own origin.
    it('puts the API address before a relative signed URL', () => {
        expect(buildFileUrl('/files/thumbs/a.webp?sig=1')).toBe(`${API_BASE}/files/thumbs/a.webp?sig=1`);
    });

    it('leaves an absolute URL as it is', () => {
        expect(buildFileUrl('https://bucket.example/a.webp')).toBe('https://bucket.example/a.webp');
    });

    it('has no URL for none', () => {
        expect(buildFileUrl(null)).toBeNull();
    });
});
