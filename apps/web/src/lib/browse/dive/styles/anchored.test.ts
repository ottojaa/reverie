// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, type DiveSettings } from '../defaults.js';
import { PRESETS, toPresetSettings } from '../rig/presets.js';
import { grow } from './grow.js';
import { open } from './open.js';
import { buildAnchored } from './testScene.js';

const PRESET_3 = toPresetSettings(PRESETS[2]!, 1);
const idsOf = (calls: Array<{ id: string }>) => calls.map((call) => call.id);

describe('open with Preset 3', () => {
    const { calls } = buildAnchored(open, PRESET_3, { flights: 4 });
    const byId = (id: string) => calls.find((call) => call.id === `dive:open:${id}`);

    it('has an opening, the new page fading in, its content growing, the old page, and a flight for every picture, and no still copy', () => {
        expect(idsOf(calls).sort()).toEqual([
            'dive:open:carrier',
            'dive:open:content',
            'dive:open:fly-0',
            'dive:open:fly-1',
            'dive:open:fly-2',
            'dive:open:fly-3',
            'dive:open:opening',
            'dive:open:parent',
        ]);
    });

    it('opens from the tile picture box, rounded, to the area under the header, in the page colour', () => {
        const frames = byId('opening')?.keyframes ?? [];

        expect(frames[0]).toMatchObject({ clipPath: 'inset(100px 740px calc(100% - 220px) 100px round 10px)', backgroundColor: 'var(--background)' });
        expect(frames[1]).toMatchObject({ clipPath: 'inset(0px 0px calc(100% - 700px) 0px round 0px)', backgroundColor: 'var(--background)' });
    });

    it('fades the page in between inFrom and inTo, and grows its content from newScale', () => {
        expect(byId('carrier')?.keyframes).toEqual([{ opacity: 0 }, { opacity: 0, offset: 0.3 }, { opacity: 1, offset: 0.9 }, { opacity: 1 }]);
        expect(byId('content')?.keyframes).toEqual([{ transform: 'scale(0.71)' }, { transform: 'scale(1)' }]);
    });

    it('grows and fades the old page by the old-page settings', () => {
        expect(byId('parent')?.keyframes).toEqual([
            { transform: 'scale(1)', opacity: 1 },
            { opacity: 0, offset: 0.8 },
            { transform: 'scale(1.05)', opacity: 0 },
        ]);
    });

    it('flies each picture from its tile box to its card, rounding the corners to the card by the end', () => {
        const frames = byId('fly-1')?.keyframes ?? [];

        expect(frames).toEqual([
            { left: '140px', top: '100px', width: '40px', height: '60px', borderRadius: '0px' },
            { left: '270px', top: '150px', width: '200px', height: '150px', borderRadius: '8px' },
        ]);
    });

    it('gives every animation the same timing, and plays going up backwards over returnPct of the time', () => {
        expect(new Set(calls.map((call) => JSON.stringify(call.options))).size).toBe(1);
        expect(byId('opening')?.options).toMatchObject({ duration: 430, fill: 'both', direction: 'normal' });

        const up = buildAnchored(open, PRESET_3, { way: 'up', flights: 4 }).calls;

        expect(up.every((call) => call.options['direction'] === 'reverse' && call.options['duration'] === (430 * 55) / 100)).toBe(true);
    });
});

describe('open with another set of settings', () => {
    const settings: DiveSettings = {
        ...PRESET_3,
        opening: 'fade',
        pics: 'fade',
        ghostOut: 20,
        tint: 'yes',
        inFrom: 10,
        inTo: 50,
        newScale: 90,
        oldScale: 100,
        oldOpacity: 30,
    };
    const { calls } = buildAnchored(open, settings);
    const byId = (id: string) => calls.find((call) => call.id === `dive:open:${id}`);

    it('has no opening, only the page fading in, and the tile pictures fading by ghostOut where they were', () => {
        expect(idsOf(calls).sort()).toEqual(['dive:open:carrier', 'dive:open:content', 'dive:open:parent', 'dive:open:still']);
        expect(byId('carrier')?.keyframes).toEqual([{ opacity: 0 }, { opacity: 0, offset: 0.1 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }]);
        expect(byId('still')?.keyframes).toEqual([{ opacity: 1 }, { opacity: 0, offset: 0.2 }, { opacity: 0 }]);
        expect(byId('content')?.keyframes[0]).toEqual({ transform: 'scale(0.9)' });
    });

    it('starts an opening in the card colour with tint on, and ends it in the page colour', () => {
        const frames = buildAnchored(open, { ...settings, opening: 'grow' }).calls.find((call) => call.id === 'dive:open:opening')?.keyframes ?? [];

        expect(frames[0]).toMatchObject({ backgroundColor: 'var(--card)' });
        expect(frames[1]).toMatchObject({ backgroundColor: 'var(--background)' });
    });

    it('fades the tile pictures instead of flying them when they cannot all fly, even with pics on travel', () => {
        const { calls: faded } = buildAnchored(open, PRESET_3, { flights: 0 });

        expect(idsOf(faded)).toContain('dive:open:still');
        expect(idsOf(faded).some((id) => id.includes('fly-'))).toBe(false);
    });

    it('fades nothing and flies nothing for a tile with no pictures (a private folder)', () => {
        const { calls: bare } = buildAnchored(open, PRESET_3, { pictures: false });

        expect(idsOf(bare).sort()).toEqual(['dive:open:carrier', 'dive:open:content', 'dive:open:opening', 'dive:open:parent']);
    });
});

describe('grow with the tuner defaults', () => {
    const settings: DiveSettings = { ...DEFAULT_SETTINGS, style: 'grow' };
    const { calls, styles } = buildAnchored(grow, settings);
    const byId = (id: string) => calls.find((call) => call.id === `dive:grow:${id}`);

    it('scales the page to the picture width at the picture corner and cuts it to the picture height, then opens it', () => {
        const frames = byId('carrier')?.keyframes ?? [];

        expect(frames[0]).toMatchObject({ transform: 'translate(100px, 100px) scale(0.16)', backgroundColor: 'var(--background)' });
        expect(frames[1]).toMatchObject({ transform: 'translate(0px, 0px) scale(1)', clipPath: 'inset(0px 0px calc(100% - 700px) 0px round 0px)' });
    });

    it('has the content fading in, the old page growing, and the tile pictures riding on the page', () => {
        expect(idsOf(calls).sort()).toEqual(['dive:grow:carrier', 'dive:grow:content', 'dive:grow:parent', 'dive:grow:pictures']);
        expect(byId('pictures')?.keyframes).toEqual([{ opacity: 1 }, { opacity: 0, offset: 0.5 }, { opacity: 0 }]);
    });

    it('anchors the scaling at the page corner', () => {
        expect(styles.some((entry) => (entry.values as { transformOrigin?: string }).transformOrigin === '0 0')).toBe(true);
    });

    it('has no tile pictures riding on it for a tile with none', () => {
        expect(idsOf(buildAnchored(grow, settings, { pictures: false }).calls)).not.toContain('dive:grow:pictures');
    });
});

describe('grow with another set of settings', () => {
    const settings: DiveSettings = { ...PRESET_3, style: 'grow', tint: 'yes', ghostOut: 20, inFrom: 10, inTo: 50, oldScale: 100, oldOpacity: 30, oldBy: 60 };
    const { calls } = buildAnchored(grow, settings);
    const byId = (id: string) => calls.find((call) => call.id === `dive:grow:${id}`);

    it('starts the page in the card colour with tint on, and ends it in the page colour', () => {
        const frames = byId('carrier')?.keyframes ?? [];

        expect(frames[0]).toMatchObject({ backgroundColor: 'var(--card)' });
        expect(frames[1]).toMatchObject({ backgroundColor: 'var(--background)' });
    });

    it('takes the content, the tile pictures and the old page from their own settings', () => {
        expect(byId('content')?.keyframes).toEqual([{ opacity: 0 }, { opacity: 0, offset: 0.1 }, { opacity: 1, offset: 0.5 }, { opacity: 1 }]);
        expect(byId('pictures')?.keyframes).toEqual([{ opacity: 1 }, { opacity: 0, offset: 0.2 }, { opacity: 0 }]);
        expect(byId('parent')?.keyframes).toEqual([
            { transform: 'scale(1)', opacity: 1 },
            { opacity: 0.3, offset: 0.6 },
            { transform: 'scale(1)', opacity: 0.3 },
        ]);
    });
});

describe('both without a tile', () => {
    it('play swap, with its ids', () => {
        for (const style of [grow, open]) {
            const ids = idsOf(buildAnchored(style, PRESET_3, { tile: null }).calls);

            expect(ids.length).toBeGreaterThan(0);
            expect(ids.every((id) => id.startsWith('dive:swap:'))).toBe(true);
        }
    });
});
