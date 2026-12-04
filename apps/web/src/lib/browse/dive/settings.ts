import { DEFAULT_SETTINGS, type DiveSettings } from './defaults.js';
import { readRigSettings } from './rig/storage.js';

export {
    DEFAULT_SETTINGS,
    toDuration,
    type DiveEasing,
    type DiveOpening,
    type DiveOrigin,
    type DivePictures,
    type DiveSettings,
    type DiveTint,
} from './defaults.js';

/** The settings to play now. Read once when a dive begins and kept for all of it. */
export function currentSettings(): DiveSettings {
    return readRigSettings() ?? DEFAULT_SETTINGS;
}

/** Whether a push moves the dive itself, so the new page must be on screen under it. */
export function followsPush(settings: DiveSettings): boolean {
    return settings.follow === 'yes';
}
