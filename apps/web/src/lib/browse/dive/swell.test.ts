// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SWELL, stageSwell } from './swell.js';

describe('stageSwell', () => {
    beforeEach(() => {
        vi.stubGlobal('matchMedia', () => ({ matches: false }));
    });

    afterEach(() => {
        vi.unstubAllGlobals();
    });

    it('moves nothing when reduced motion is on', () => {
        vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(prefers-reduced-motion: reduce)' }));

        const tile = document.createElement('div');
        const swell = stageSwell(tile);

        swell.to(0.5);
        swell.to(1);
        swell.release();

        expect(tile.hasAttribute('style')).toBe(false);
    });

    it('grows the tile with the push, to 1.06 at a full push and no further', () => {
        const tile = document.createElement('div');
        const swell = stageSwell(tile);

        swell.to(0.5);
        expect(tile.style.transform).toBe(`scale(${1 + SWELL * 0.5})`);
        expect(tile.style.transition).toBe('none');

        swell.to(1);
        expect(tile.style.transform).toBe('scale(1.06)');

        swell.to(3);
        expect(tile.style.transform).toBe('scale(1.06)');
    });

    it("leaves no inline style when it is released, so the tile's own transition brings it home", () => {
        const tile = document.createElement('div');
        const swell = stageSwell(tile);

        swell.to(0.8);
        swell.release();

        expect(tile.hasAttribute('style') ? tile.getAttribute('style') : '').toBe('');
        expect(tile.style.transform).toBe('');
        expect(tile.style.transition).toBe('');
    });

    it('treats a push back to nothing as a release', () => {
        const tile = document.createElement('div');
        const swell = stageSwell(tile);

        swell.to(0.8);
        swell.to(0);

        expect(tile.style.transform).toBe('');
        expect(tile.style.transition).toBe('');
    });

    it("keeps the tile's own inline styles when it is released", () => {
        const tile = document.createElement('div');

        tile.style.opacity = '0.5';

        const swell = stageSwell(tile);

        swell.to(1);
        swell.release();

        expect(tile.style.opacity).toBe('0.5');
    });
});
