package com.reverie.app.ui.screens.viewer.insight

import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs

/**
 * The note under a photo's place when its GPS position was fixed well before or after the photo. Ports
 * `formatPositionNote` of libs/shared/src/helpers/position-age.ts and runs the same cases (position-notes.json).
 */

/** Mirrors POSITION_AGE_LIMIT_SECONDS in libs/shared/src/helpers/position-age.ts. */
private const val POSITION_AGE_LIMIT_SECONDS = 30 * 60L

private val FIX_TIME = DateTimeFormatter.ofPattern("HH:mm", Locale.ENGLISH)
private val FIX_DAY_AND_TIME = DateTimeFormatter.ofPattern("d MMM HH:mm", Locale.ENGLISH)

/** "Position from 17:23 — 4 h before the photo", or null when no note is needed. */
fun positionNote(takenAt: String?, ageSeconds: Long?): String? {
    if (ageSeconds == null || abs(ageSeconds) <= POSITION_AGE_LIMIT_SECONDS) return null

    // `taken_at` is the capture clock as if UTC, so reading in UTC gives the fix's time in the photo's own zone.
    val taken = takenAt?.let { runCatching { Instant.parse(it).atZone(ZoneOffset.UTC) }.getOrNull() } ?: return null
    val fix = taken.minusSeconds(ageSeconds)
    val format = if (fix.toLocalDate() == taken.toLocalDate()) FIX_TIME else FIX_DAY_AND_TIME
    val side = if (ageSeconds > 0) "before" else "after"

    return "Position from ${format.format(fix)} — ${toDuration(abs(ageSeconds))} $side the photo"
}

private fun toDuration(seconds: Long): String {
    if (seconds < 3_600) return "${seconds / 60} min"
    if (seconds < 86_400) return "${seconds / 3_600} h"
    val days = seconds / 86_400

    return if (days == 1L) "1 day" else "$days days"
}
