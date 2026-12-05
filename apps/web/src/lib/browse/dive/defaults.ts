/** The curves the easing control names; `custom` is a cubic-bezier from `x1..y2`, `spring` a `linear()` from `bounce`. */
export type DiveEasing = 'standard' | 'emphasized' | 'out' | 'inout' | 'linear' | 'custom' | 'spring';

/** What the pages grow around: the middle of what is visible, or the folder's tile (the middle again with none on screen). */
export type DiveOrigin = 'centre' | 'folder';

/** `open`: the new page opens up from the folder, or fades in where it is. */
export type DiveOpening = 'grow' | 'fade';

/** `open`: the folder's pictures travel to their places in the new page, or fade out where they are. */
export type DivePictures = 'travel' | 'fade';

/** The opening while it grows: the page's own colour, or a shade lighter that darkens as it grows. */
export type DiveTint = 'no' | 'yes';

/**
 * Everything a dive style reads, with the tuner's names and units (design/folder-dive.html): durations in ms, the
 * rest in percent unless it says otherwise.
 */
export interface DiveSettings {
    style: string;
    /** Going into a folder; going up takes `returnPct` percent of it. */
    duration: number;
    returnPct: number;
    easing: DiveEasing;
    /** How far below critical damping a `spring` easing sits. */
    bounce: number;
    /** The `custom` easing's two control points. */
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    /** `open`: how the new page appears, and what the folder's four pictures do. */
    opening: DiveOpening;
    pics: DivePictures;
    /** The folder's pictures that do not travel are gone by this share of the move (`grow`, and `open` with fading pictures). */
    ghostOut: number;
    /** The opening's colour while it grows (`grow`, and `open` with a growing opening). */
    tint: DiveTint;
    /** The new page starts to appear at this share of the time, and is fully there by `inTo`. */
    inFrom: number;
    inTo: number;
    /** The new page starts at this size. */
    newScale: number;
    /** `zoom`: the new page is fully there by this share of the move. */
    newBy: number;
    /** The old page fades to this opacity by `oldBy` of the time, growing to `oldScale` meanwhile. */
    oldOpacity: number;
    oldBy: number;
    oldScale: number;
    /** `through`: the old content is gone in `outMs`, the new starts after `inDelay` and takes `inMs`; both change size by `amount` percent. */
    outMs: number;
    inDelay: number;
    inMs: number;
    amount: number;
    origin: DiveOrigin;
    /** Whether a push moves the dive itself (then it needs the new page on screen) or only swells the tile. */
    follow: 'yes' | 'no';
    /** How much of the dive a full push covers. */
    followTo: number;
    /** Playback speed: 1 is real speed, .1 plays a dive ten times as slowly. */
    rate: number;
}

/** Preset 1 of the tuner: the dive the app has always played. */
export const DEFAULT_SETTINGS: DiveSettings = {
    style: 'swap',
    duration: 260,
    returnPct: 100,
    easing: 'out',
    bounce: 12,
    x1: 0.3,
    y1: 0,
    x2: 0.1,
    y2: 1,
    opening: 'grow',
    pics: 'travel',
    ghostOut: 50,
    tint: 'no',
    inFrom: 25,
    inTo: 100,
    newScale: 93,
    newBy: 60,
    oldOpacity: 0,
    oldBy: 60,
    oldScale: 100,
    outMs: 110,
    inDelay: 60,
    inMs: 240,
    amount: 3,
    origin: 'centre',
    follow: 'yes',
    followTo: 35,
    rate: 1,
};

/** How long a dive of this way lasts: going up takes `returnPct` percent of going in. */
export function toDuration(way: 'in' | 'up', settings: DiveSettings): number {
    return way === 'up' ? (settings.duration * settings.returnPct) / 100 : settings.duration;
}
