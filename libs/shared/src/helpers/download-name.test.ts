import { describe, expect, it } from 'vitest';
import { toDownloadName } from './download-name.js';

describe('toDownloadName', () => {
    it('keeps the name of a photo that was not edited', () => {
        expect(toDownloadName({ original_filename: 'IMG_1.HEIC', mime_type: 'image/jpeg', is_edited: false })).toBe('IMG_1.HEIC');
    });

    it('takes the extension of the format that is served when it differs', () => {
        expect(toDownloadName({ original_filename: 'IMG_1.HEIC', mime_type: 'image/jpeg', is_edited: true })).toBe('IMG_1.jpg');
    });

    it('keeps a name whose extension is another spelling of the format', () => {
        expect(toDownloadName({ original_filename: 'beach.JPEG', mime_type: 'image/jpeg', is_edited: true })).toBe('beach.JPEG');
    });

    it('adds an extension to a name that has none', () => {
        expect(toDownloadName({ original_filename: 'beach', mime_type: 'image/png', is_edited: true })).toBe('beach.png');
    });

    it('only replaces the last extension', () => {
        expect(toDownloadName({ original_filename: 'a.b.heic', mime_type: 'image/webp', is_edited: true })).toBe('a.b.webp');
    });

    it('leaves a format it does not know alone', () => {
        expect(toDownloadName({ original_filename: 'x.raw', mime_type: 'image/x-raw', is_edited: true })).toBe('x.raw');
    });
});
