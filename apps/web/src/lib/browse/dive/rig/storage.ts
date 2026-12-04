import type { DiveSettings } from '../defaults.js';
import { parseSettings } from './sanitise.js';

/** Where the settings live: on this device, like the zoom and the layout. The panel writes them. */
export const DIVE_SETTINGS_STORAGE_KEY = 'reverie:dive-settings:v1';

/** The stored settings, made safe; null when none are stored or the storage cannot be read. Never throws. */
export function readRigSettings(): DiveSettings | null {
    try {
        const stored = window.localStorage.getItem(DIVE_SETTINGS_STORAGE_KEY);

        return stored === null ? null : parseSettings(stored);
    } catch {
        return null;
    }
}
