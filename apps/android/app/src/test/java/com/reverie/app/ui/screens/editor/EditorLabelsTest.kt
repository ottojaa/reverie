package com.reverie.app.ui.screens.editor

import com.reverie.app.editor.recipe.PhotoEditFilterId
import org.junit.Assert.assertEquals
import org.junit.Test

class EditorLabelsTest {
    @Test fun `a tilt reads as a whole number or one decimal, with a real minus`() {
        assertEquals("0°", degrees(0.0))
        assertEquals("−4°", degrees(-4.0))
        assertEquals("12.5°", degrees(12.5))
        assertEquals("−0.3°", degrees(-0.32))
        assertEquals("45°", degrees(44.97))
    }

    @Test fun `an adjustment shows its sign`() {
        assertEquals("+18", signed(18.0))
        assertEquals("−7", signed(-7.0))
        assertEquals("0", signed(0.0))
        assertEquals("0", signed(-0.2))
    }

    @Test fun `every filter has a name to show`() {
        assertEquals("Vivid", filterName(PhotoEditFilterId.VIVID))
        assertEquals("Noir", filterName(PhotoEditFilterId.NOIR))
    }
}
