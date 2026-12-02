package com.reverie.app.ui.screens.document

import com.reverie.app.data.trim.TrimJobState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class TrimOutcomesTest {
    @Test
    fun `an outcome is shown only over the video it belongs to`() {
        val states = mapOf("a" to TrimJobState.Failed, "b" to TrimJobState.Copied("copy"))

        assertEquals(TrimJobState.Failed, outcomeToShow(states, "a"))
        assertEquals(TrimJobState.Copied("copy"), outcomeToShow(states, "b"))
        assertNull(outcomeToShow(states, "c"))
    }

    @Test
    fun `a running trim is not an outcome`() {
        assertNull(outcomeToShow(mapOf("a" to TrimJobState.Pending("job")), "a"))
    }
}
