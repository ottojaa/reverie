/**
 * Saying that a photo's GPS position is older (or newer) than the photo: a camera can write its last known position
 * instead of a fresh fix, so the stored coordinate may be where the phone was hours earlier. The place is still shown,
 * with a note. The Android app ports the formatting (PositionNote.kt) and runs the same cases
 * (fixtures/position-notes.json).
 */

/** A fix this close to the capture time, on either side, needs no note. */
export const POSITION_AGE_LIMIT_SECONDS = 30 * 60;

const UTC_OFFSET = /^([+-])(0\d|1[0-4]):([0-5]\d)$/;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function toOffsetMillis(offset: string | null): number | null {
    const match = offset === null ? null : UTC_OFFSET.exec(offset);

    if (!match) return null;

    const minutes = Number(match[2]) * 60 + Number(match[3]);

    return (match[1] === '-' ? -minutes : minutes) * 60_000;
}

/**
 * The capture instant minus the GPS instant in whole seconds, positive when the fix is older than the photo.
 * `takenAt` is the capture clock reading as if it were UTC and `offset` the zone that clock was in ('+02:00').
 * Null when any of the three is unknown. Rounded down, so `takenAt` minus the age never falls before the fix.
 */
export function toPositionAgeSeconds(takenAt: Date | null, offset: string | null, gpsAt: Date | null): number | null {
    const offsetMillis = toOffsetMillis(offset);

    if (!takenAt || !gpsAt || offsetMillis === null) return null;

    return Math.floor((takenAt.getTime() - offsetMillis - gpsAt.getTime()) / 1000);
}

function toDuration(seconds: number): string {
    if (seconds < 3600) return `${Math.floor(seconds / 60)} min`;

    if (seconds < 86_400) return `${Math.floor(seconds / 3600)} h`;

    const days = Math.floor(seconds / 86_400);

    return days === 1 ? '1 day' : `${days} days`;
}

/** "4 h before" or "12 days after" for a position that needs a note; null otherwise. */
export function formatPositionAge(ageSeconds: number | null | undefined): string | null {
    if (ageSeconds == null || Math.abs(ageSeconds) <= POSITION_AGE_LIMIT_SECONDS) return null;

    return `${toDuration(Math.abs(ageSeconds))} ${ageSeconds > 0 ? 'before' : 'after'}`;
}

/**
 * "Position from 17:23 — 4 h before the photo", or null when no note is needed. `takenAt` is the response's capture
 * clock (as if UTC), so the fix's time and day come out in the photo's own zone whatever zone this runs in.
 */
export function formatPositionNote(takenAt: string | null | undefined, ageSeconds: number | null | undefined): string | null {
    const age = formatPositionAge(ageSeconds);

    if (!age || ageSeconds == null || !takenAt) return null;

    const taken = new Date(takenAt);
    const fix = new Date(taken.getTime() - ageSeconds * 1000);

    if (Number.isNaN(fix.getTime())) return null;

    const isSameDay = fix.toISOString().slice(0, 10) === taken.toISOString().slice(0, 10);
    const day = isSameDay ? '' : `${fix.getUTCDate()} ${MONTHS[fix.getUTCMonth()]} `;
    const time = fix.toISOString().slice(11, 16);

    return `Position from ${day}${time} — ${age} the photo`;
}
