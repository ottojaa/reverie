package com.reverie.app.editor.render

import com.reverie.app.editor.recipe.PhotoEditAdjust
import com.reverie.app.editor.recipe.PhotoEditFilter
import com.reverie.app.editor.recipe.PhotoEditFilterId
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PhotoRendererColorTest {
    private fun grade(pixel: Int, adjust: PhotoEditAdjust = PhotoEditAdjust(), filter: PhotoEditFilter? = null): Int =
        render(recipe(adjust = adjust, filter = filter), solidPhoto(4, 4, pixel))[1, 1]

    private fun grey(level: Int) = argb(level, level, level)

    /** Moving the slider up (to +60) must raise [channel] of [pixel]; down (to -60) must lower it. */
    private fun moves(slider: (Double) -> PhotoEditAdjust, pixel: Int, channel: (Int) -> Int, up: Boolean) {
        val before = channel(pixel)
        val after = channel(grade(pixel, slider(if (up) 60.0 else -60.0)))
        assertTrue("level $before -> $after", if (up) after > before else after < before)
    }

    @Test
    fun `every slider at zero changes nothing`() {
        val photo = knownPhoto(7, 5)
        assertTrue(ColorPipeline(PhotoEditAdjust(), null).isIdentity)
        assertTrue(render(recipe(), photo).pixels.contentEquals(IntArray(35) { photo.argb(it % 7, it / 7) }))
    }

    @Test
    fun `exposure brightens when raised and darkens when lowered`() {
        moves({ PhotoEditAdjust(exposure = it) }, grey(110), ::red, up = true)
        moves({ PhotoEditAdjust(exposure = it) }, grey(110), ::red, up = false)
    }

    @Test
    fun `brightness moves the midtones and keeps black and white`() {
        moves({ PhotoEditAdjust(brightness = it) }, grey(110), ::red, up = true)
        moves({ PhotoEditAdjust(brightness = it) }, grey(110), ::red, up = false)
        assertEquals(0, red(grade(grey(0), PhotoEditAdjust(brightness = 80.0))))
        assertEquals(255, red(grade(grey(255), PhotoEditAdjust(brightness = -80.0))))
    }

    @Test
    fun `contrast pushes light tones lighter and dark tones darker`() {
        // Light tones get lighter and dark tones darker as contrast goes up; the other way as it goes down.
        moves({ PhotoEditAdjust(contrast = it) }, grey(190), ::red, up = true)
        moves({ PhotoEditAdjust(contrast = it) }, grey(190), ::red, up = false)
        assertTrue(red(grade(grey(70), PhotoEditAdjust(contrast = 60.0))) < 70)
        assertTrue(red(grade(grey(70), PhotoEditAdjust(contrast = -60.0))) > 70)
    }

    @Test
    fun `highlights act on the bright end and leave the dark end`() {
        moves({ PhotoEditAdjust(highlights = it) }, grey(200), ::red, up = true)
        moves({ PhotoEditAdjust(highlights = it) }, grey(200), ::red, up = false)
        assertEquals(30, red(grade(grey(30), PhotoEditAdjust(highlights = 80.0))))
    }

    @Test
    fun `shadows act on the dark end and leave the bright end`() {
        moves({ PhotoEditAdjust(shadows = it) }, grey(50), ::red, up = true)
        moves({ PhotoEditAdjust(shadows = it) }, grey(50), ::red, up = false)
        assertEquals(230, red(grade(grey(230), PhotoEditAdjust(shadows = 80.0))))
    }

    @Test
    fun `whites move the white point and blacks move the black point`() {
        moves({ PhotoEditAdjust(whites = it) }, grey(235), ::red, up = true)
        moves({ PhotoEditAdjust(whites = it) }, grey(235), ::red, up = false)
        moves({ PhotoEditAdjust(blacks = it) }, grey(15), ::red, up = true)
        moves({ PhotoEditAdjust(blacks = it) }, grey(15), ::red, up = false)
    }

    @Test
    fun `saturation up widens the colour and down takes it to grey`() {
        val color = argb(180, 100, 60)
        val more = grade(color, PhotoEditAdjust(saturation = 60.0))
        assertTrue(red(more) - blue(more) > red(color) - blue(color))
        val none = grade(color, PhotoEditAdjust(saturation = -100.0))
        assertEquals(red(none), green(none))
        assertEquals(green(none), blue(none))
    }

    @Test
    fun `warmth up reddens and down blues`() {
        val warm = grade(grey(128), PhotoEditAdjust(warmth = 60.0))
        assertTrue(red(warm) > blue(warm))
        val cool = grade(grey(128), PhotoEditAdjust(warmth = -60.0))
        assertTrue(blue(cool) > red(cool))
    }

    @Test
    fun `tint up goes magenta and down goes green`() {
        val magenta = grade(grey(128), PhotoEditAdjust(tint = 60.0))
        assertTrue(green(magenta) < red(magenta))
        val green = grade(grey(128), PhotoEditAdjust(tint = -60.0))
        assertTrue(green(green) > red(green))
    }

    @Test
    fun `vignette darkens the corners and not the centre`() {
        val picture = render(recipe(adjust = PhotoEditAdjust(vignette = 80.0)), solidPhoto(41, 41, grey(200)))
        assertEquals(200, red(picture[20, 20]))
        assertTrue(red(picture[0, 0]) < 140)
        val lighter = render(recipe(adjust = PhotoEditAdjust(vignette = -80.0)), solidPhoto(41, 41, grey(100)))
        assertTrue(red(lighter[0, 0]) > 100)
    }

    @Test
    fun `a filter at strength zero is the same as no filter, for every filter`() {
        val photo = knownPhoto(6, 4)
        val plain = render(recipe(), photo)
        for (id in PhotoEditFilterId.entries) {
            val filtered = render(recipe(filter = PhotoEditFilter(id, 0.0)), photo)
            assertTrue("$id", plain.pixels.contentEquals(filtered.pixels))
        }
    }

    @Test
    fun `every filter changes the picture at full strength and more strength changes it more`() {
        val photo = knownPhoto(6, 4)
        val plain = render(recipe(), photo)
        for (id in PhotoEditFilterId.entries) {
            val half = render(recipe(filter = PhotoEditFilter(id, 0.5)), photo)
            val full = render(recipe(filter = PhotoEditFilter(id, 1.0)), photo)
            assertTrue("$id changes the picture", !plain.pixels.contentEquals(full.pixels))
            assertTrue("$id: half is between none and full", distance(plain, half) < distance(plain, full))
        }
    }

    @Test
    fun `mono and noir take the colour out`() {
        for (id in listOf(PhotoEditFilterId.MONO, PhotoEditFilterId.NOIR)) {
            val result = grade(argb(200, 90, 40), filter = PhotoEditFilter(id, 1.0))
            assertEquals("$id", red(result), green(result))
            assertEquals("$id", green(result), blue(result))
        }
    }

    @Test
    fun `warm and cool lean the picture their way`() {
        val warm = grade(grey(128), filter = PhotoEditFilter(PhotoEditFilterId.WARM, 1.0))
        assertTrue(red(warm) > blue(warm))
        val cool = grade(grey(128), filter = PhotoEditFilter(PhotoEditFilterId.COOL, 1.0))
        assertTrue(blue(cool) > red(cool))
    }

    @Test
    fun `the preview and the strip render of the same recipe agree pixel for pixel`() {
        val photo = knownPhoto(37, 23)
        val adjust = PhotoEditAdjust(exposure = 20.0, contrast = 30.0, saturation = 25.0, warmth = 10.0, vignette = 40.0)
        val recipe = recipe(quarterTurns = 1, straighten = 7.0, adjust = adjust, filter = PhotoEditFilter(PhotoEditFilterId.FILM, 0.7))
        val (width, height) = PhotoRenderer.fullSize(recipe, photo)
        val whole = IntArray(width * height)
        PhotoRenderer.resample(recipe, photo, width, height, 0, height, PhotoRenderer.OPAQUE_BLACK, whole)
        ColorPipeline(recipe.adjust, recipe.filter).apply(whole, 0, height, width, height)
        assertTrue(whole.contentEquals(render(recipe, photo).pixels))
    }

    private fun distance(a: Picture, b: Picture): Long =
        a.pixels.indices.sumOf { i ->
            (Math.abs(red(a.pixels[i]) - red(b.pixels[i])) + Math.abs(green(a.pixels[i]) - green(b.pixels[i])) +
                Math.abs(blue(a.pixels[i]) - blue(b.pixels[i]))).toLong()
        }
}
