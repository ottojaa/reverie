import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../defaults.js';
import { PRESET_3_SETTINGS } from '../testPreset.js';
import { toSettingsLine } from './controls.js';
import { FIRST_PRESET, PRESETS, isPreset, toPresetSettings } from './presets.js';

/** The three presets as the tuner's own copy button gives them. */
const TUNER_PRESET_1 =
    '{"style":"swap","duration":260,"returnPct":100,"easing":"out","inFrom":25,"inTo":100,"newScale":93,"oldOpacity":0,"oldBy":60,"oldScale":100,"origin":"centre","follow":"yes","followTo":35}';
const TUNER_PRESET_2 =
    '{"style":"swap","duration":320,"returnPct":65,"easing":"emphasized","inFrom":20,"inTo":100,"newScale":92,"oldOpacity":0,"oldBy":40,"oldScale":105,"origin":"folder","follow":"yes","followTo":70}';

const TUNER_PRESET_3 =
    '{"style":"open","opening":"grow","pics":"travel","duration":430,"returnPct":55,"easing":"custom","x1":0.34,"y1":0.11,"x2":0.1,"y2":1,"inFrom":30,"inTo":90,"newScale":71,"oldOpacity":0,"oldBy":80,"oldScale":105,"tint":"no","follow":"yes","followTo":40}';

const withoutRate = (line: string) =>
    JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(line) as Record<string, unknown>).filter(([key]) => key !== 'rate')));

describe('presets', () => {
    it("are what the dive's own tests play as Preset 3", () => {
        expect(PRESET_3_SETTINGS).toEqual(toPresetSettings(PRESETS[2]!, 1));
    });

    it('are three: Preset 1, Preset 2 and Preset 3', () => {
        expect(PRESETS.map((preset) => preset.label)).toEqual(['Preset 1', 'Preset 2', 'Preset 3']);
    });

    it("copy as the tuner's JSON, with the playback speed after it", () => {
        expect(toSettingsLine(toPresetSettings(PRESETS[0]!, 1))).toBe(TUNER_PRESET_1.replace('}', ',"rate":1}'));
        expect(toSettingsLine(toPresetSettings(PRESETS[1]!, 0.5))).toBe(TUNER_PRESET_2.replace('}', ',"rate":0.5}'));
        expect(toSettingsLine(toPresetSettings(PRESETS[2]!, 1))).toBe(TUNER_PRESET_3.replace(/}$/, ',"rate":1}'));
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
