import { DEFAULT_SETTINGS, type DiveSettings } from '../defaults.js';

/** The settings a preset names: the rest are the tuner's defaults. */
export const PRESET_KEYS = [
    'style',
    'opening',
    'pics',
    'duration',
    'returnPct',
    'easing',
    'x1',
    'y1',
    'x2',
    'y2',
    'inFrom',
    'inTo',
    'newScale',
    'oldOpacity',
    'oldBy',
    'oldScale',
    'origin',
    'tint',
    'follow',
    'followTo',
] as const;

export type PresetValues = Pick<DiveSettings, (typeof PRESET_KEYS)[number]>;

export interface Preset {
    label: string;
    values: PresetValues;
}

const PRESET_2: PresetValues = {
    style: 'swap',
    opening: DEFAULT_SETTINGS.opening,
    pics: DEFAULT_SETTINGS.pics,
    duration: 320,
    returnPct: 65,
    easing: 'emphasized',
    x1: DEFAULT_SETTINGS.x1,
    y1: DEFAULT_SETTINGS.y1,
    x2: DEFAULT_SETTINGS.x2,
    y2: DEFAULT_SETTINGS.y2,
    inFrom: 20,
    inTo: 100,
    newScale: 92,
    oldOpacity: 0,
    oldBy: 40,
    oldScale: 105,
    origin: 'folder',
    tint: DEFAULT_SETTINGS.tint,
    follow: 'yes',
    followTo: 70,
};

const PRESET_3: PresetValues = {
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
    origin: DEFAULT_SETTINGS.origin,
    tint: 'no',
    follow: 'yes',
    followTo: 40,
};

const PRESET_1: PresetValues = {
    style: DEFAULT_SETTINGS.style,
    opening: DEFAULT_SETTINGS.opening,
    pics: DEFAULT_SETTINGS.pics,
    duration: DEFAULT_SETTINGS.duration,
    returnPct: DEFAULT_SETTINGS.returnPct,
    easing: DEFAULT_SETTINGS.easing,
    x1: DEFAULT_SETTINGS.x1,
    y1: DEFAULT_SETTINGS.y1,
    x2: DEFAULT_SETTINGS.x2,
    y2: DEFAULT_SETTINGS.y2,
    inFrom: DEFAULT_SETTINGS.inFrom,
    inTo: DEFAULT_SETTINGS.inTo,
    newScale: DEFAULT_SETTINGS.newScale,
    oldOpacity: DEFAULT_SETTINGS.oldOpacity,
    oldBy: DEFAULT_SETTINGS.oldBy,
    oldScale: DEFAULT_SETTINGS.oldScale,
    origin: DEFAULT_SETTINGS.origin,
    tint: DEFAULT_SETTINGS.tint,
    follow: DEFAULT_SETTINGS.follow,
    followTo: DEFAULT_SETTINGS.followTo,
};

/** The three presets from the tuner; Preset 1 is the app's default dive. */
export const FIRST_PRESET: Preset = { label: 'Preset 1', values: PRESET_1 };

export const PRESETS: readonly Preset[] = [FIRST_PRESET, { label: 'Preset 2', values: PRESET_2 }, { label: 'Preset 3', values: PRESET_3 }];

/** A preset as whole settings: the tuner's defaults for what it does not name, and the playback speed as it is now. */
export function toPresetSettings(preset: Preset, rate: number): DiveSettings {
    return { ...DEFAULT_SETTINGS, ...preset.values, rate };
}

/** Whether the settings are this preset, whatever the playback speed. */
export function isPreset(preset: Preset, settings: DiveSettings): boolean {
    const whole = toPresetSettings(preset, settings.rate);

    return (Object.keys(whole) as Array<keyof DiveSettings>).every((key) => whole[key] === settings[key]);
}
