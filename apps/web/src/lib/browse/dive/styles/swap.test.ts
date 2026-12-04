import { describe, expect, it, vi } from 'vitest';
import { toEasing } from '../easing.js';
import { DEFAULT_SETTINGS, type DiveSettings } from '../settings.js';
import { swap } from './swap.js';
import type { DiveScene, DiveWay } from './style.js';

interface Call {
    element: string;
    keyframes: unknown[];
    options: Record<string, unknown>;
    id: string;
}

/** The tuner's Preset 2 (design/folder-dive.html), the numbers the style must read. */
const PRESET_2: DiveSettings = {
    ...DEFAULT_SETTINGS,
    duration: 320,
    returnPct: 65,
    easing: 'emphasized',
    inFrom: 20,
    inTo: 100,
    newScale: 92,
    oldOpacity: 0,
    oldBy: 40,
    oldScale: 105,
    origin: 'folder',
    followTo: 70,
};

function build(settings: DiveSettings, way: DiveWay = 'in', tile: DiveScene['tile'] = null) {
    const calls: Call[] = [];
    const toElement = (name: string) => ({
        animate(keyframes: unknown[], options: Record<string, unknown>) {
            const animation = { id: '' };

            calls.push({
                element: name,
                keyframes,
                options,
                get id() {
                    return animation.id;
                },
            });

            return animation;
        },
    });
    const pivot = vi.fn();
    const scene = {
        way,
        leaving: toElement(way === 'in' ? 'parent' : 'child'),
        arriving: toElement(way === 'in' ? 'child' : 'parent'),
        parent: toElement('parent'),
        child: toElement('child'),
        tile,
        view: { left: 0, top: 0, width: 1000, height: 600 },
        easing: toEasing(settings),
        pivot,
        add: vi.fn(),
        style: vi.fn(),
    } as unknown as DiveScene;

    swap.build(scene, settings);

    return { calls, pivot };
}

const byId = (calls: Call[], id: string) => calls.find((call) => call.id === `dive:swap:${id}`);

describe('swap with the default settings (the dive the app has always played)', () => {
    const { calls } = build(DEFAULT_SETTINGS);

    it('fades the old page out by 60% of the time without changing its size', () => {
        expect(byId(calls, 'parent-opacity')?.keyframes).toEqual([{ opacity: 1 }, { opacity: 0, offset: 0.6 }, { opacity: 0 }]);
        expect(byId(calls, 'parent-transform')?.keyframes).toEqual([
            { transform: 'scale(1)', easing: 'cubic-bezier(.3,0,1,1)' },
            { transform: 'scale(1)', offset: 0.6 },
            { transform: 'scale(1)' },
        ]);
    });

    it('fades the new page in from 25% of the time to the end while it grows from 93% to 100%, landing softly', () => {
        expect(byId(calls, 'child-opacity')?.keyframes).toEqual([{ opacity: 0 }, { opacity: 0, offset: 0.25, easing: 'ease-out' }, { opacity: 1, offset: 1 }]);
        expect(byId(calls, 'child-transform')?.keyframes).toEqual([
            { transform: 'scale(0.93)' },
            { transform: 'scale(0.93)', offset: 0.25, easing: 'cubic-bezier(.16,1,.3,1)' },
            { transform: 'scale(1)' },
        ]);
    });

    it('lasts 260 ms, linear, and plays up backwards', () => {
        expect(byId(calls, 'parent-opacity')?.options).toEqual({ duration: 260, easing: 'linear', fill: 'both', direction: 'normal' });
        expect(byId(build(DEFAULT_SETTINGS, 'up').calls, 'parent-opacity')?.options).toMatchObject({ duration: 260, direction: 'reverse' });
    });

    it('animates only opacity and transform, each under an id of the form dive:swap:<part>', () => {
        expect(calls.map((call) => call.id).sort()).toEqual([
            'dive:swap:child-opacity',
            'dive:swap:child-transform',
            'dive:swap:parent-opacity',
            'dive:swap:parent-transform',
        ]);

        for (const call of calls) {
            const properties = new Set(call.keyframes.flatMap((frame) => Object.keys(frame as object)));

            expect([...properties].filter((key) => !['offset', 'easing'].includes(key)).every((key) => key === 'opacity' || key === 'transform')).toBe(true);
        }
    });

    it('grows both pages around the middle of what is visible', () => {
        const { pivot } = build(DEFAULT_SETTINGS);

        expect(pivot).toHaveBeenCalledTimes(2);
        expect(pivot.mock.calls.every(([, point]) => point.x === 500 && point.y === 300)).toBe(true);
    });
});

describe('swap with the numbers of Preset 2', () => {
    const tile = { box: { left: 100, top: 40, width: 152, height: 120 } };
    const { calls, pivot } = build(PRESET_2, 'in', tile);

    it('reads every setting the tuner reads', () => {
        expect(byId(calls, 'parent-transform')?.keyframes).toEqual([
            { transform: 'scale(1)', easing: 'cubic-bezier(.3,0,1,1)' },
            { transform: 'scale(1.05)', offset: 0.4 },
            { transform: 'scale(1.05)' },
        ]);
        expect(byId(calls, 'parent-opacity')?.keyframes).toEqual([{ opacity: 1 }, { opacity: 0, offset: 0.4 }, { opacity: 0 }]);
        expect(byId(calls, 'child-transform')?.keyframes).toEqual([
            { transform: 'scale(0.92)' },
            { transform: 'scale(0.92)', offset: 0.2, easing: 'cubic-bezier(.2,0,0,1)' },
            { transform: 'scale(1)' },
        ]);
        expect(byId(calls, 'child-opacity')?.keyframes).toEqual([{ opacity: 0 }, { opacity: 0, offset: 0.2, easing: 'ease-out' }, { opacity: 1, offset: 1 }]);
    });

    it('grows around the folder tile, and going up takes 65% of the time', () => {
        expect(pivot.mock.calls.every(([, point]) => point.x === 176 && point.y === 100)).toBe(true);
        expect(byId(build(PRESET_2, 'up', tile).calls, 'child-opacity')?.options).toMatchObject({ duration: 208, direction: 'reverse' });
    });

    it('is fully there by the time the settings say, with a last frame to hold it', () => {
        const partial = build({ ...PRESET_2, inTo: 60 }).calls;

        expect(byId(partial, 'child-opacity')?.keyframes).toEqual([
            { opacity: 0 },
            { opacity: 0, offset: 0.2, easing: 'ease-out' },
            { opacity: 1, offset: 0.6 },
            { opacity: 1 },
        ]);
    });

    it('grows around the middle with no tile on screen', () => {
        const { pivot: centred } = build(PRESET_2);

        expect(centred.mock.calls.every(([, point]) => point.x === 500 && point.y === 300)).toBe(true);
    });
});
