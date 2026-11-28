package com.reverie.app.ui.screens.search

import org.junit.Assert.assertEquals
import org.junit.Test

private const val SENTENCE = "kuitit viime kuussa"

private const val MARKERS =
    """read:"type:receipt kuitit" read:"date:2026-10-01..2026-10-31 viime kuussa""""

/** How a recent search reads: what was typed or picked, not what was read from the words. */
class RecentLabelTest {
    private fun assertLabel(expected: String, recent: String) = assertEquals(expected, toRecentLabel(recent))

    @Test fun `a sentence read into filters reads as typed`() =
        assertLabel(SENTENCE, "$SENTENCE type:receipt date:2026-10-01..2026-10-31 $MARKERS")

    @Test fun `a picked filter shows beside the words`() {
        assertLabel("lisbon", "lisbon")
        assertLabel("lisbon type:photo", "lisbon type:photo")
    }

    @Test fun `a read date changed since shows, and the type still as read does not`() = assertLabel(
        "$SENTENCE date:2026-09-01..2026-09-30",
        "$SENTENCE type:receipt $MARKERS date:2026-09-01..2026-09-30",
    )

    @Test fun `a second value on a read key shows both`() = assertLabel(
        "$SENTENCE type:receipt type:photo",
        "$SENTENCE type:receipt date:2026-10-01..2026-10-31 $MARKERS type:photo",
    )

    @Test fun `a filter picked beside read ones shows`() = assertLabel(
        "$SENTENCE category:household",
        "$SENTENCE type:receipt date:2026-10-01..2026-10-31 $MARKERS category:household",
    )

    @Test fun `a search of picked filters only shows them`() =
        assertLabel("category:receipt tag:lisbon-trip", "category:receipt tag:lisbon-trip")
}
