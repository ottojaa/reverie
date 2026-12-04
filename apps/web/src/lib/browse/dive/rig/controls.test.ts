import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type DiveSettings } from '../defaults.js';
import { STYLES } from '../styles/index.js';
import { listControls, listShownControls, listStyleOptions, toSettingsLine, toValueText, type RangeControl } from './controls.js';

const keysOf = (settings: DiveSettings) => listShownControls(settings).map((control) => control.key);

describe("the controls shown per style (the tuner's `when` rules)", () => {
    it('swap shows the timing, the new and old page, the origin and the push', () => {
        expect(keysOf(DEFAULT_SETTINGS)).toEqual([
            'style',
            'duration',
            'returnPct',
            'easing',
            'inFrom',
            'inTo',
            'newScale',
            'oldOpacity',
            'oldBy',
            'oldScale',
            'origin',
            'follow',
            'followTo',
            'rate',
        ]);
    });

    it('zoom swaps the swap-only inFrom and inTo for newBy', () => {
        expect(keysOf({ ...DEFAULT_SETTINGS, style: 'zoom' })).toEqual([
            'style',
            'duration',
            'returnPct',
            'easing',
            'newScale',
            'newBy',
            'oldOpacity',
            'oldBy',
            'oldScale',
            'origin',
            'follow',
            'followTo',
            'rate',
        ]);
    });

    it('through shows its own three timings and the size change, and none of the page controls', () => {
        expect(keysOf({ ...DEFAULT_SETTINGS, style: 'through' })).toEqual([
            'style',
            'outMs',
            'inDelay',
            'inMs',
            'amount',
            'easing',
            'origin',
            'follow',
            'followTo',
            'rate',
        ]);
    });

    it('grow shows when the tile pictures are gone and the opening tint, and neither the new page size nor the origin', () => {
        expect(keysOf({ ...DEFAULT_SETTINGS, style: 'grow' })).toEqual([
            'style',
            'duration',
            'returnPct',
            'easing',
            'ghostOut',
            'inFrom',
            'inTo',
            'oldOpacity',
            'oldBy',
            'oldScale',
            'tint',
            'follow',
            'followTo',
            'rate',
        ]);
    });

    it('open shows the opening and the pictures, the new page size, and the tint only for an opening that grows', () => {
        const open = { ...DEFAULT_SETTINGS, style: 'open', opening: 'grow', pics: 'travel' } as const;

        expect(keysOf(open)).toEqual([
            'style',
            'opening',
            'pics',
            'duration',
            'returnPct',
            'easing',
            'inFrom',
            'inTo',
            'newScale',
            'oldOpacity',
            'oldBy',
            'oldScale',
            'tint',
            'follow',
            'followTo',
            'rate',
        ]);
        expect(keysOf({ ...open, opening: 'fade' })).not.toContain('tint');
        expect(keysOf({ ...open, pics: 'fade' })).toContain('ghostOut');
        expect(keysOf(open)).not.toContain('ghostOut');
        expect(keysOf(open)).not.toContain('origin');
    });

    it('shows the spring bounce only for a spring and the four curve points only for a custom curve', () => {
        expect(keysOf({ ...DEFAULT_SETTINGS, easing: 'spring' })).toContain('bounce');
        expect(keysOf({ ...DEFAULT_SETTINGS, easing: 'spring' })).not.toContain('x1');
        expect(keysOf({ ...DEFAULT_SETTINGS, easing: 'custom' })).toEqual(expect.arrayContaining(['x1', 'y1', 'x2', 'y2']));
        expect(keysOf({ ...DEFAULT_SETTINGS, easing: 'custom' })).not.toContain('bounce');
        expect(keysOf(DEFAULT_SETTINGS)).not.toContain('bounce');
    });

    it('hides how far a full push goes when the dive does not follow the push', () => {
        expect(keysOf({ ...DEFAULT_SETTINGS, follow: 'no' })).not.toContain('followTo');
    });

    it("leaves out the tuner controls that are not the rig's: layout and head", () => {
        const all = listControls().map((control) => control.key as string);

        for (const left of ['layout', 'head']) expect(all).not.toContain(left);
    });
});

describe('the style control', () => {
    it('lists only the registered styles', () => {
        expect(
            listStyleOptions()
                .map(([name]) => name)
                .sort(),
        ).toEqual(Object.keys(STYLES).sort());
    });

    it("uses the tuner's labels", () => {
        expect(Object.fromEntries(listStyleOptions())).toEqual({
            zoom: 'Whole page zooms and fades',
            swap: 'Old page grows out, new page grows in',
            through: 'Fade through, scaled from the folder',
            grow: 'Tile grows into the page',
            open: 'Folder opens where it is',
        });
    });
});

describe("the tuner's ranges, steps and units", () => {
    const range = (key: string) => listControls().find((control): control is RangeControl => control.kind === 'range' && control.key === key);

    it('are kept', () => {
        expect(range('duration')).toMatchObject({ label: 'Duration', min: 50, max: 1500, step: 10, unit: ' ms' });
        expect(range('returnPct')).toMatchObject({ label: 'Way back up takes', min: 20, max: 200, step: 5, unit: '% of that' });
        expect(range('amount')).toMatchObject({ min: 0, max: 100, step: 0.5, unit: '%' });
        expect(range('followTo')).toMatchObject({ label: 'A full push covers', min: 5, max: 100, step: 5, unit: '% of the move' });
        expect(range('oldOpacity')).toMatchObject({ unit: '% visible' });
        expect(range('y1')).toMatchObject({ min: -1, max: 2, step: 0.01, unit: '' });
        expect(range('oldScale')).toMatchObject({ min: 100, max: 200 });
    });

    it('show their value with the unit', () => {
        expect(toValueText(range('duration')!, DEFAULT_SETTINGS)).toBe('260 ms');
        expect(toValueText(range('oldOpacity')!, DEFAULT_SETTINGS)).toBe('0% visible');
    });
});

describe('the settings line', () => {
    it("has the shown controls' keys only, in order", () => {
        expect(Object.keys(JSON.parse(toSettingsLine({ ...DEFAULT_SETTINGS, style: 'through' })) as object)).toEqual(
            keysOf({ ...DEFAULT_SETTINGS, style: 'through' }),
        );
    });

    it('is one line', () => {
        expect(toSettingsLine(DEFAULT_SETTINGS)).not.toContain('\n');
    });
});
