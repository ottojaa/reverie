package com.reverie.app.ui.screens.viewer.insight

// Mirrors libs/shared/src/helpers/capture-time.ts, which says what each `taken_at_offset` means.

/** The offset of a capture time known only as a UTC instant: the zone of the camera's clock is unknown. */
const val UTC_ONLY_OFFSET = "-00:00"

fun isUtcOnlyCapture(offset: String?): Boolean = offset == UTC_ONLY_OFFSET
