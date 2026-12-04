import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type DiveSettings } from '../defaults.js';
import { zoom } from './zoom.js';
import { buildStyle } from './testScene.js';

const ZOOM: DiveSettings = {
    ...DEFAULT_SETTINGS,
    style: 'zoom',
    duration: 320,
    easing: 'standard',
    newScale: 90,
    newBy: 60,
    oldOpacity: 0,
    oldBy: 50,
    oldScale: 100,
    returnPct: 100,
};

describe('zoom, with the numbers the tuner reads for its last branch of build', () => {
    const { calls } = buildStyle(zoom, ZOOM);
    const byId = (id: string) => calls.find((call) => call.id === `dive:zoom:${id}`);

    it('gives each page one animation under dive:zoom:<part>', () => {
        expect(calls.map((call) => call.id).sort()).toEqual(['dive:zoom:child', 'dive:zoom:parent']);
    });

    it('grows the new page from newScale and fades it in by newBy of the move', () => {
        expect(byId('child')?.keyframes).toEqual([
            { transform: 'scale(0.9)', opacity: 0 },
            { opacity: 1, offset: 0.6 },
            { transform: 'scale(1)', opacity: 1 },
        ]);
    });

    it('grows the old page to oldScale and fades it to oldOpacity by oldBy of the move', () => {
        expect(byId('parent')?.keyframes).toEqual([
            { transform: 'scale(1)', opacity: 1 },
            { opacity: 0, offset: 0.5 },
            { transform: 'scale(1)', opacity: 0 },
        ]);
    });

    it('puts the chosen easing on the animation itself, so the percentages are shares of the eased move', () => {
        expect(byId('child')?.options).toEqual({ duration: 320, easing: 'cubic-bezier(.3,0,.1,1)', fill: 'both', direction: 'normal' });
        expect(byId('parent')?.options).toEqual(byId('child')?.options);
    });

    it('goes up as the same animations backwards, over returnPct of the time', () => {
        const up = buildStyle(zoom, { ...ZOOM, returnPct: 65 }, 'up').calls;

        expect(up.every((call) => call.options['direction'] === 'reverse' && call.options['duration'] === 208)).toBe(true);
    });

    it('reads every setting the tuner reads: oldScale, oldOpacity and the new numbers', () => {
        const custom = buildStyle(zoom, { ...ZOOM, newScale: 70, newBy: 80, oldOpacity: 25, oldBy: 30, oldScale: 140 }).calls;

        expect(custom.find((call) => call.id === 'dive:zoom:child')?.keyframes).toEqual([
            { transform: 'scale(0.7)', opacity: 0 },
            { opacity: 1, offset: 0.8 },
            { transform: 'scale(1)', opacity: 1 },
        ]);
        expect(custom.find((call) => call.id === 'dive:zoom:parent')?.keyframes).toEqual([
            { transform: 'scale(1)', opacity: 1 },
            { opacity: 0.25, offset: 0.3 },
            { transform: 'scale(1.4)', opacity: 0.25 },
        ]);
    });

    it('is the one style that seeks by the eased move, and the lead is the new page', () => {
        expect(zoom.seekBy).toBe('move');
    });

    it('grows around the folder tile or the middle of what is visible, as origin says', () => {
        const tile = { box: { left: 100, top: 50, width: 200, height: 100 } };
        const folder = buildStyle(zoom, { ...ZOOM, origin: 'folder' }, 'in', tile);
        const centre = buildStyle(zoom, { ...ZOOM, origin: 'centre' }, 'in', tile);
        const none = buildStyle(zoom, { ...ZOOM, origin: 'folder' });

        expect(folder.pivots.map((pivot) => pivot.point)).toEqual([
            { x: 200, y: 100 },
            { x: 200, y: 100 },
        ]);
        expect(centre.pivots.map((pivot) => pivot.point)).toEqual([
            { x: 500, y: 300 },
            { x: 500, y: 300 },
        ]);
        expect(none.pivots.map((pivot) => pivot.point)).toEqual([
            { x: 500, y: 300 },
            { x: 500, y: 300 },
        ]);
    });

    it('draws the child page in front', () => {
        expect(zoom.front).toBe('child');
    });
});
