/**
 * Reading a capture time's offset (`taken_at_offset`). `taken_at` is a clock reading stored as if it were UTC, and the
 * instant is that minus the offset:
 * - '+02:00', '-05:30': the local clock as written, in that zone.
 * - null: the local clock as written, zone unknown.
 * - `UTC_ONLY_OFFSET`: the file recorded only the UTC instant, so `taken_at` is that instant and the local zone is
 *   unknown. Show it in the viewer's own zone.
 * '+00:00' is a local clock that was on UTC. The Android app mirrors this (CaptureOffset.kt) and runs the same cases
 * (fixtures/capture-times.json).
 */

/** RFC 3339 section 4.3: the time in UTC is known, the offset to local time is not. */
export const UTC_ONLY_OFFSET = '-00:00';

export function isUtcOnlyCapture(offset: string | null | undefined): boolean {
    return offset === UTC_ONLY_OFFSET;
}
