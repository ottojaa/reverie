package com.reverie.app.editor.render

import com.reverie.app.editor.recipe.PhotoEditAdjust
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class AutoEnhanceTest {
    private fun gradient(width: Int, height: Int, low: Int, high: Int) =
        ArrayPixels(width, height, IntArray(width * height) { i ->
            val level = low + (high - low) * (i % width) / (width - 1)
            argb(level, level, level)
        })

    @Test
    fun `the same photo always gives the same sliders`() {
        val photo = knownPhoto(300, 200)
        assertEquals(AutoEnhance.adjustFor(photo), AutoEnhance.adjustFor(photo))
        assertEquals(AutoEnhance.adjustFor(photo), AutoEnhance.adjustFor(knownPhoto(300, 200)))
    }

    @Test
    fun `a dark photo is brightened and a bright one is darkened`() {
        assertTrue(AutoEnhance.adjustFor(gradient(64, 16, 0, 90)).exposure > 0)
        assertTrue(AutoEnhance.adjustFor(gradient(64, 16, 150, 255)).exposure < 0)
    }

    @Test
    fun `a flat photo gets contrast and a full range one does not`() {
        assertTrue(AutoEnhance.adjustFor(gradient(64, 16, 100, 150)).contrast > 0)
        assertTrue(AutoEnhance.adjustFor(gradient(64, 16, 0, 255)).contrast <= 0)
    }

    @Test
    fun `a washed out photo gets its blacks pulled down and its whites pushed up`() {
        val adjust = AutoEnhance.adjustFor(gradient(64, 16, 60, 200))
        assertTrue(adjust.blacks < 0)
        assertTrue(adjust.whites > 0)
    }

    @Test
    fun `the sliders stay within what the editor allows and are whole numbers`() {
        for (photo in listOf(gradient(64, 16, 0, 20), gradient(64, 16, 235, 255), knownPhoto(500, 400))) {
            val adjust = AutoEnhance.adjustFor(photo)
            val values = listOf(adjust.exposure, adjust.contrast, adjust.highlights, adjust.shadows, adjust.whites, adjust.blacks, adjust.saturation)
            assertTrue(values.all { it in -40.0..40.0 && it == Math.rint(it) })
            assertEquals(PhotoEditAdjust().brightness, adjust.brightness, 0.0)
        }
    }

    @Test
    fun `applying the sliders to a dark photo brightens it`() {
        val dark = gradient(64, 16, 0, 90)
        val enhanced = render(recipe(adjust = AutoEnhance.adjustFor(dark)), dark)
        assertTrue(enhanced.pixels.average() > render(recipe(), dark).pixels.average())
    }
}
