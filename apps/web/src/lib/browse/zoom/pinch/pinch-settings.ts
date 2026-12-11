import { useCallback } from 'react';
import { useLocalStorage } from 'usehooks-ts';

/** How a pinch over the folder page feels; set on the settings page and kept on the device. */
export interface PinchSettings {
    /** How far one pinch goes: a multiplier on the zoom per px of pinch. */
    reach: number;
    /** How long the settle onto the nearest stop takes, in ms. */
    settleMs: number;
    /** How long the next layout takes to dissolve in, in ms. */
    dissolveMs: number;
    /** How long after the fingers stop moving the settle starts, in ms. */
    idleMs: number;
    /** How much the zoom slows near each stop (0 for none). */
    pull: number;
    /** Which stops a pinch passes through: each at least 1.55 times the last ("fewer"), or all nine. */
    stops: PinchStopsChoice;
}

export type PinchStopsChoice = 'fewer' | 'every';

type NumberSetting = Exclude<keyof PinchSettings, 'stops'>;

/** The defaults, from the try-it page. */
export const PINCH_DEFAULTS: PinchSettings = { reach: 1.5, settleMs: 300, dissolveMs: 300, idleMs: 80, pull: 0.5, stops: 'fewer' };

/** Each number's range and step, as the try-it page's knobs had them. */
export const PINCH_RANGES: Record<NumberSetting, { min: number; max: number; step: number }> = {
    reach: { min: 0.4, max: 2.5, step: 0.1 },
    settleMs: { min: 150, max: 600, step: 10 },
    dissolveMs: { min: 100, max: 500, step: 10 },
    idleMs: { min: 30, max: 250, step: 10 },
    pull: { min: 0, max: 0.9, step: 0.05 },
};

/** "Fewer, further apart": each pinch stop at least this many times the last. */
const FEWER_SPACING = 1.55;

export const PINCH_SETTINGS_STORAGE_KEY = 'reverie:pinch-zoom:v1';

/** The size ratio between neighbouring pinch stops the choice asks for. */
export function spacingOf(choice: PinchStopsChoice): number {
    return choice === 'fewer' ? FEWER_SPACING : 1;
}

function toNumber(value: unknown, key: NumberSetting): number {
    const { min, max } = PINCH_RANGES[key];

    if (typeof value !== 'number' || !Number.isFinite(value)) return PINCH_DEFAULTS[key];

    return Math.min(max, Math.max(min, value));
}

/** Stored settings (JSON) made safe: a missing, unknown or out-of-range value is its default or the nearest end of its range. */
export function parsePinchSettings(stored: string): PinchSettings {
    let value: unknown;

    try {
        value = JSON.parse(stored);
    } catch {
        return PINCH_DEFAULTS;
    }

    if (typeof value !== 'object' || value === null) return PINCH_DEFAULTS;

    const record = value as Record<string, unknown>;

    return {
        reach: toNumber(record.reach, 'reach'),
        settleMs: toNumber(record.settleMs, 'settleMs'),
        dissolveMs: toNumber(record.dissolveMs, 'dissolveMs'),
        idleMs: toNumber(record.idleMs, 'idleMs'),
        pull: toNumber(record.pull, 'pull'),
        stops: record.stops === 'every' ? 'every' : 'fewer',
    };
}

/** The settings as stored, read when a pinch begins; the defaults when none are stored or storage cannot be read. Never throws. */
export function readPinchSettings(): PinchSettings {
    try {
        const stored = window.localStorage.getItem(PINCH_SETTINGS_STORAGE_KEY);

        return stored === null ? PINCH_DEFAULTS : parsePinchSettings(stored);
    } catch {
        return PINCH_DEFAULTS;
    }
}

/** The settings for the settings page: the current values, a change to one, and the way back to the defaults. */
export function usePinchSettings(): { settings: PinchSettings; change: (next: Partial<PinchSettings>) => void; reset: () => void } {
    const [settings, setSettings, remove] = useLocalStorage<PinchSettings>(PINCH_SETTINGS_STORAGE_KEY, PINCH_DEFAULTS, {
        deserializer: parsePinchSettings,
    });
    const change = useCallback((next: Partial<PinchSettings>) => setSettings((previous) => ({ ...previous, ...next })), [setSettings]);

    return { settings, change, reset: remove };
}
