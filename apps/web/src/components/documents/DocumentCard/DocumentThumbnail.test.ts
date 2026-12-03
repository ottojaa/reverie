import type { Document } from '@reverie/shared';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DocumentThumbnail } from './DocumentThumbnail';

function render(mimeType: string): string {
    const document = { id: 'd1', mime_type: mimeType, original_filename: 'clip.bin', thumbnail_status: 'pending', duration_seconds: 75 } as Document;

    return renderToStaticMarkup(createElement(DocumentThumbnail, { document }));
}

describe('DocumentThumbnail', () => {
    // Uploads keep a MIME type as the sender wrote it, and the Videos tab lists `Video/MP4` by the same case-insensitive rule.
    it('shows the duration of a video whatever the case of its MIME type', () => {
        expect(render('video/mp4')).toContain('1:15');
        expect(render('Video/MP4')).toContain('1:15');
    });

    it('shows no duration on a file', () => {
        expect(render('application/pdf')).not.toContain('1:15');
    });

    describe('a tile without a picture', () => {
        afterEach(() => vi.unstubAllGlobals());

        function renderTile(filename: string, isCompact: boolean, thumbnail = false): string {
            const document = {
                id: 'd1',
                mime_type: 'application/pdf',
                original_filename: filename,
                thumbnail_status: thumbnail ? 'complete' : 'pending',
                thumbnail_urls: thumbnail ? { sm: '/t.jpg', md: '/t.jpg', lg: '/t.jpg' } : null,
            } as unknown as Document;

            return renderToStaticMarkup(createElement(DocumentThumbnail, { document, variant: 'tile', isCompact }));
        }

        it('names its extension when compact', () => {
            expect(renderTile('scan.pdf', true)).toContain('>PDF<');
            expect(renderTile('backup.zip', true)).toContain('>ZIP<');
        });

        it('keeps the icon alone at the normal size and with no extension', () => {
            expect(renderTile('scan.pdf', false)).not.toContain('>PDF<');
            expect(renderTile('README', true)).not.toContain('uppercase');
        });

        it('puts no badge on a picture', () => {
            vi.stubGlobal(
                'Image',
                class {
                    src = '';
                    complete = false;
                    width = 0;
                    height = 0;
                },
            );
            expect(renderTile('scan.pdf', true, true)).not.toContain('>PDF<');
        });
    });
});
