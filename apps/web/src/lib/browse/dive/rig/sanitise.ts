import { DEFAULT_SETTINGS, type DiveSettings } from '../defaults.js';
import { listControls, type ChoiceControl, type RangeControl } from './controls.js';

/** Every style the tuner has, built here or not: told apart from a name nobody has heard of. */
const TUNER_STYLES = ['grow', 'zoom', 'swap', 'through', 'open'];

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function toNumber(control: RangeControl, raw: unknown): number {
    if (typeof raw !== 'number' || !Number.isFinite(raw)) return DEFAULT_SETTINGS[control.key];

    return Math.min(control.max, Math.max(control.min, raw));
}

/** The option the control lists that `raw` is; undefined when it is none of them. */
function toOption(control: ChoiceControl, raw: unknown): string | number | undefined {
    return control.options.find((option) => option.value === raw)?.value;
}

/**
 * Stored settings made whole and safe before anything plays them.
 * - A missing key takes Preset 1's value.
 * - A number is clamped to its control's range; a string where a number belongs takes Preset 1's value.
 * - An option the control does not list takes Preset 1's value, and so does a style that is not registered (the style
 *   control lists only registered ones).
 * - Something that is not an object, or a style nobody has heard of, takes the whole of Preset 1.
 * - Keys no control has are dropped.
 */
export function sanitiseSettings(raw: unknown): DiveSettings {
    if (!isRecord(raw)) return DEFAULT_SETTINGS;

    const named = raw['style'];

    if (named !== undefined && !(typeof named === 'string' && TUNER_STYLES.includes(named))) return DEFAULT_SETTINGS;

    const settings: DiveSettings = { ...DEFAULT_SETTINGS };

    for (const control of listControls()) {
        if (control.kind === 'range') {
            settings[control.key] = toNumber(control, raw[control.key]);
            continue;
        }

        const option = toOption(control, raw[control.key]);

        // The control's options are this setting's own values, so one found has the setting's type.
        if (option !== undefined) Object.assign(settings, { [control.key]: option });
    }

    return settings;
}

/** Settings as they are stored (JSON text), made safe: broken JSON takes the whole of Preset 1. */
export function parseSettings(stored: string): DiveSettings {
    try {
        return sanitiseSettings(JSON.parse(stored));
    } catch {
        return DEFAULT_SETTINGS;
    }
}
