/** Pure helpers for playing a video's HLS renditions and its original file; the players live beside useHlsSource. */

/** The quality choice: `AUTO_QUALITY` lets hls.js pick the rung, `ORIGINAL_QUALITY` plays the uploaded file, any other value is a rung's index. */
export const AUTO_QUALITY = -1;

export const ORIGINAL_QUALITY = -2;

/** What this device remembers across videos: only the choice between Auto and Original, a pinned rung belongs to its video. */
export type QualityPreference = 'auto' | 'original';

export const QUALITY_PREFERENCE_STORAGE_KEY = 'reverie:video-quality:v1';

export interface QualityLevel {
    /** Index into hls.js's level list; the value to set `currentLevel` to. */
    index: number;
    label: string;
}

/** Picture size of a rung, as the ladder defines it: by the shorter side, so portrait videos read like landscape ones. */
export function toQualityLabel(level: { width?: number; height?: number; bitrate?: number }): string {
    const shorterSide = Math.min(level.width || Infinity, level.height || Infinity);

    if (Number.isFinite(shorterSide)) return `${shorterSide}p`;

    if (level.bitrate) return `${Math.round(level.bitrate / 1000)} kbps`;

    return 'Unknown';
}

/** Rungs best-first, as a player's menu lists them. */
export function toQualityLevels(levels: { width?: number; height?: number; bitrate?: number }[]): QualityLevel[] {
    return levels.map((level, index) => ({ index, label: toQualityLabel(level) })).sort((a, b) => b.index - a.index);
}

/**
 * The key of the transcode set a master URL points at (`/files/hls/{exp}/{sig}/{key}/master.m3u8`), which stays the
 * same when a refetch signs the set again. Null for anything else.
 */
export function toSetKey(hlsUrl: string | null): string | null {
    if (!hlsUrl) return null;

    return /\/files\/hls\/\d+\/[^/]+\/([0-9a-f]{64})\//.exec(hlsUrl)?.[1] ?? null;
}

/** A rendition request the server refused because the token ran out (410) or no longer verifies (403). */
export function isTokenRefusal(status: number | undefined): boolean {
    return status === 403 || status === 410;
}

/**
 * Reads the stored preference (useLocalStorage keeps it as JSON): Auto for anything but Original, such as a value from
 * a later version or a hand-edited one.
 */
export function parseQualityPreference(stored: string): QualityPreference {
    try {
        return JSON.parse(stored) === 'original' ? 'original' : 'auto';
    } catch {
        return 'auto';
    }
}

export function toInitialQuality(preference: QualityPreference): number {
    return preference === 'original' ? ORIGINAL_QUALITY : AUTO_QUALITY;
}

/** The preference a pick in the menu sets; null for a rung, which leaves it as it was. */
export function toRememberedPreference(quality: number): QualityPreference | null {
    if (quality === ORIGINAL_QUALITY) return 'original';

    return quality === AUTO_QUALITY ? 'auto' : null;
}

/** What the menu's button reads. `playingLabel` is the rung Auto is playing. */
export function toButtonLabel(levels: QualityLevel[], selected: number, playingLabel: string | null): string {
    if (selected === ORIGINAL_QUALITY) return 'Original';

    const pinned = levels.find((level) => level.index === selected)?.label;

    if (pinned) return pinned;

    return playingLabel ? `Auto · ${playingLabel}` : 'Auto';
}

/** Whether a signed file URL (`…?e={unix seconds}&s=…`) is past its expiry. False for a URL that carries none. */
export function isExpiredUrl(url: string, now: number): boolean {
    const expires = /[?&]e=(\d+)/.exec(url)?.[1];

    return expires !== undefined && Number(expires) * 1000 <= now;
}
