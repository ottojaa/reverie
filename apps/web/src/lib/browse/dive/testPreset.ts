import { DEFAULT_SETTINGS, type DiveSettings } from './defaults.js';

/**
 * Preset 3 (the clipped opening that grows from the folder, with the pictures flying) as whole settings, for the tests of
 * every style that is anchored to the folder's tile. It lives beside them, not with the test panel's presets, so that
 * the tests stand on their own when the test panel and its module are removed.
 */
export const PRESET_3_SETTINGS: DiveSettings = {
    ...DEFAULT_SETTINGS,
    style: 'open',
    opening: 'grow',
    pics: 'travel',
    duration: 430,
    returnPct: 55,
    easing: 'custom',
    x1: 0.34,
    y1: 0.11,
    x2: 0.1,
    y2: 1,
    inFrom: 30,
    inTo: 90,
    newScale: 71,
    oldOpacity: 0,
    oldBy: 80,
    oldScale: 105,
    tint: 'no',
    follow: 'yes',
    followTo: 40,
};
