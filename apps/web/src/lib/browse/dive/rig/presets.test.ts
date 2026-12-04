import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../defaults.js';
import { toSettingsLine } from './controls.js';
import { FIRST_PRESET, PRESETS, isPreset, toPresetSettings } from './presets.js';

/** The two presets as the tuner's own copy button gives them. */
const TUNER_PRESET_1 =
    '{"style":"swap","duration":260,"returnPct":100,"easing":"out","inFrom":25,"inTo":100,"newScale":93,"oldOpacity":0,"oldBy":60,"oldScale":100,"origin":"centre","follow":"yes","followTo":35}';
const TUNER_PRESET_2 =
    '{"style":"swap","duration":320,"returnPct":65,"easing":"emphasized","inFrom":20,"inTo":100,"newScale":92,"oldOpacity":0,"oldBy":40,"oldScale":105,"origin":"folder","follow":"yes","followTo":70}';

const withoutRate = (line: string) =>
    JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(line) as Record<string, unknown>).filter(([key]) => key !== 'rate')));

describe('presets', () => {
    it('are two: Preset 1 and Preset 2, with no third', () => {
        expect(PRESETS.map((preset) => preset.label)).toEqual(['Preset 1', 'Preset 2']);
    });

    it("copy as the tuner's JSON, with the playback speed after it", () => {
        expect(toSettingsLine(toPresetSettings(PRESETS[0]!, 1))).toBe(TUNER_PRESET_1.replace('}', ',"rate":1}'));
        expect(toSettingsLine(toPresetSettings(PRESETS[1]!, 0.5))).toBe(TUNER_PRESET_2.replace('}', ',"rate":0.5}'));
        expect(withoutRate(toSettingsLine(DEFAULT_SETTINGS))).toBe(TUNER_PRESET_1);
    });

    it('keep the playback speed they find', () => {
        expect(toPresetSettings(PRESETS[1]!, 0.1).rate).toBe(0.1);
    });

    it('apply the tuner defaults for the settings they do not name', () => {
        const settings = toPresetSettings(PRESETS[1]!, 1);

        expect(settings.bounce).toBe(12);
        expect(settings.newBy).toBe(60);
        expect(settings.outMs).toBe(110);
    });

    it('are marked when every key matches, whatever the speed', () => {
        expect(isPreset(FIRST_PRESET, DEFAULT_SETTINGS)).toBe(true);
        expect(isPreset(FIRST_PRESET, { ...DEFAULT_SETTINGS, rate: 0.25 })).toBe(true);
        expect(isPreset(PRESETS[1]!, toPresetSettings(PRESETS[1]!, 0.1))).toBe(true);
        expect(isPreset(PRESETS[1]!, DEFAULT_SETTINGS)).toBe(false);
    });

    it('are not marked once any key differs, even one the panel is not showing', () => {
        expect(isPreset(FIRST_PRESET, { ...DEFAULT_SETTINGS, duration: 270 })).toBe(false);
        expect(isPreset(FIRST_PRESET, { ...DEFAULT_SETTINGS, bounce: 13 })).toBe(false);
        expect(isPreset(FIRST_PRESET, { ...DEFAULT_SETTINGS, newBy: 65 })).toBe(false);
        expect(isPreset(FIRST_PRESET, { ...DEFAULT_SETTINGS, style: 'zoom' })).toBe(false);
    });
});
