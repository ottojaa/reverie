import { useCallback } from 'react';
import { useLocalStorage } from 'usehooks-ts';
import { DEFAULT_SETTINGS, type DiveSettings } from '../defaults.js';
import { listShownControls, toSettingsLine, type ChoiceControl, type Control, type NumberKey } from './controls.js';
import { FIRST_PRESET, isPreset, PRESETS, toPresetSettings, type Preset } from './presets.js';
import { parseSettings } from './sanitise.js';
import { DIVE_SETTINGS_STORAGE_KEY } from './storage.js';

export interface DiveRig {
    /** What the next dive plays: stored settings made safe, so garbage in the storage shows as what plays. */
    settings: DiveSettings;
    /** The controls that apply to these settings. */
    controls: Control[];
    /** The shown settings as one line of JSON. */
    line: string;
    presets: Array<{ preset: Preset; isOn: boolean }>;
    set<K extends NumberKey>(key: K, value: number): void;
    /** Picks the option of `control` whose value reads as `raw` (a select hands back text). */
    choose(control: ChoiceControl, raw: string): void;
    /** Replaces everything but the playback speed, which stays as it is. */
    applyPreset(preset: Preset): void;
    /** Back to Preset 1, keeping the playback speed. */
    reset(): void;
}

/** The panel's state: the stored settings and what to show for them. Nothing else reads this. */
export function useDiveRig(): DiveRig {
    const [settings, setSettings] = useLocalStorage<DiveSettings>(DIVE_SETTINGS_STORAGE_KEY, DEFAULT_SETTINGS, { deserializer: parseSettings });

    const set = useCallback(<K extends NumberKey>(key: K, value: number) => setSettings((current) => ({ ...current, [key]: value })), [setSettings]);
    const choose = useCallback(
        (control: ChoiceControl, raw: string) => {
            const option = control.options.find((candidate) => String(candidate.value) === raw);

            if (option) setSettings((current) => ({ ...current, [control.key]: option.value }));
        },
        [setSettings],
    );
    const applyPreset = useCallback((preset: Preset) => setSettings((current) => toPresetSettings(preset, current.rate)), [setSettings]);

    const reset = useCallback(() => applyPreset(FIRST_PRESET), [applyPreset]);

    return {
        settings,
        controls: listShownControls(settings),
        line: toSettingsLine(settings),
        presets: PRESETS.map((preset) => ({ preset, isOn: isPreset(preset, settings) })),
        set,
        choose,
        applyPreset,
        reset,
    };
}
