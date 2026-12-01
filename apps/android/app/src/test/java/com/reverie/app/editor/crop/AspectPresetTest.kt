package com.reverie.app.editor.crop

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class AspectPresetTest {
    @Test fun `free has no lock and original keeps the photo's own shape`() {
        assertNull(AspectPreset.FREE.lockFor(1.5))
        assertEquals(1.5, AspectPreset.ORIGINAL.lockFor(1.5)!!, 0.0)
    }

    @Test fun `the presets are width over height, in the order the tab lists them`() {
        assertEquals(
            listOf("Free", "Original", "1:1", "4:5", "4:3", "3:2", "16:9", "9:16"),
            AspectPreset.entries.map { it.label },
        )
        assertEquals(0.8, AspectPreset.PORTRAIT_4_5.lockFor(2.0)!!, 1e-9)
        assertEquals(16.0 / 9.0, AspectPreset.WIDE_16_9.lockFor(2.0)!!, 1e-9)
        assertEquals(9.0 / 16.0, AspectPreset.TALL_9_16.lockFor(2.0)!!, 1e-9)
    }
}
