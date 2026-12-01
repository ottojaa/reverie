package com.reverie.app.editor.render

import com.reverie.app.editor.recipe.PhotoEditCrop
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PhotoRendererGeometryTest {
    private val photo = knownPhoto(4, 3)

    @Test
    fun `the identity recipe returns the source untouched`() {
        val odd = knownPhoto(5, 3)
        val picture = render(recipe(), odd)
        assertEquals(5, picture.width)
        assertEquals(3, picture.height)
        assertTrue(picture.pixels.contentEquals(IntArray(15) { odd.argb(it % 5, it / 5) }))
    }

    @Test
    fun `a quarter turn turns the picture clockwise`() {
        val picture = render(recipe(quarterTurns = 1), photo)
        assertEquals(3 to 4, picture.width to picture.height)
        for (x in 0 until 3) for (y in 0 until 4) assertEquals("($x,$y)", photo.argb(y, 2 - x), picture[x, y])
    }

    @Test
    fun `two turns turn it upside down and three turn it the other way`() {
        val half = render(recipe(quarterTurns = 2), photo)
        for (x in 0 until 4) for (y in 0 until 3) assertEquals(photo.argb(3 - x, 2 - y), half[x, y])
        val threeQuarters = render(recipe(quarterTurns = 3), photo)
        for (x in 0 until 3) for (y in 0 until 4) assertEquals(photo.argb(3 - y, x), threeQuarters[x, y])
    }

    @Test
    fun `flips mirror the picture`() {
        val horizontal = render(recipe(flipH = true), photo)
        val vertical = render(recipe(flipV = true), photo)
        for (x in 0 until 4) for (y in 0 until 3) {
            assertEquals(photo.argb(3 - x, y), horizontal[x, y])
            assertEquals(photo.argb(x, 2 - y), vertical[x, y])
        }
    }

    @Test
    fun `a flip is applied after the turn`() {
        val turned = render(recipe(quarterTurns = 1), photo)
        val flipped = render(recipe(quarterTurns = 1, flipH = true), photo)
        for (x in 0 until 3) for (y in 0 until 4) assertEquals(turned[2 - x, y], flipped[x, y])
    }

    @Test
    fun `a crop keeps the fractions of the frame it names`() {
        val picture = render(recipe(crop = PhotoEditCrop(0.25, 1.0 / 3, 0.5, 1.0 / 3)), photo)
        assertEquals(2 to 1, picture.width to picture.height)
        assertEquals(photo.argb(1, 1), picture[0, 0])
        assertEquals(photo.argb(2, 1), picture[1, 0])
    }

    @Test
    fun `a crop is measured on the turned frame`() {
        // Turned a quarter, the frame is 3 wide and 4 tall; the right half is the photo's bottom half.
        val picture = render(recipe(quarterTurns = 1, crop = PhotoEditCrop(0.0, 0.5, 1.0, 0.5)), photo)
        assertEquals(3 to 2, picture.width to picture.height)
        val whole = render(recipe(quarterTurns = 1), photo)
        for (x in 0 until 3) for (y in 0 until 2) assertEquals(whole[x, y + 2], picture[x, y])
    }

    @Test
    fun `the source's own EXIF turn is applied before the edit`() {
        val turnedPhoto = knownPhoto(4, 3, ExifOrientation.ROTATE_90)
        val picture = render(recipe(), turnedPhoto)
        // Orientation 6 means "rotate 90 clockwise to display", so the frame is 3 wide and 4 tall.
        assertEquals(3 to 4, picture.width to picture.height)
        for (x in 0 until 3) for (y in 0 until 4) assertEquals(turnedPhoto.argb(y, 2 - x), picture[x, y])
    }

    @Test
    fun `every EXIF orientation puts the stored pixels upright`() {
        val stored = knownPhoto(4, 3)
        val expected = mapOf(
            ExifOrientation.FLIP_HORIZONTAL to { x: Int, y: Int -> stored.argb(3 - x, y) },
            ExifOrientation.ROTATE_180 to { x: Int, y: Int -> stored.argb(3 - x, 2 - y) },
            ExifOrientation.FLIP_VERTICAL to { x: Int, y: Int -> stored.argb(x, 2 - y) },
        )
        for ((orientation, upright) in expected) {
            val picture = render(recipe(), knownPhoto(4, 3, orientation))
            for (x in 0 until 4) for (y in 0 until 3) assertEquals("$orientation ($x,$y)", upright(x, y), picture[x, y])
        }
        val transpose = render(recipe(), knownPhoto(4, 3, ExifOrientation.TRANSPOSE))
        for (x in 0 until 3) for (y in 0 until 4) assertEquals(stored.argb(y, x), transpose[x, y])
        val transverse = render(recipe(), knownPhoto(4, 3, ExifOrientation.TRANSVERSE))
        for (x in 0 until 3) for (y in 0 until 4) assertEquals(stored.argb(3 - y, 2 - x), transverse[x, y])
        val rotated270 = render(recipe(), knownPhoto(4, 3, ExifOrientation.ROTATE_270))
        for (x in 0 until 3) for (y in 0 until 4) assertEquals(stored.argb(3 - y, x), rotated270[x, y])
    }

    @Test
    fun `straightening grows the frame to keep every pixel and leaves the corners empty`() {
        val color = argb(200, 100, 50)
        val picture = render(recipe(straighten = 10.0), solidPhoto(40, 20, color))
        assertTrue("frame is wider than the photo: ${picture.width}", picture.width > 40)
        assertTrue("frame is taller than the photo: ${picture.height}", picture.height > 20)
        assertEquals(color, picture[picture.width / 2, picture.height / 2])
        assertEquals(PhotoRenderer.OPAQUE_BLACK, picture[0, 0])
    }

    @Test
    fun `the empty corners are transparent when the picture is for a PNG`() {
        val picture = render(recipe(straighten = 10.0), solidPhoto(40, 20, argb(200, 100, 50)), PhotoRenderer.TRANSPARENT)
        assertEquals(0, picture[0, 0])
    }

    @Test
    fun `straightening clockwise lowers the right side of the picture`() {
        // A photo that is white on top, black below: tilted clockwise, the horizon rises on the left and falls on the right.
        val half = ArrayPixels(60, 60, IntArray(3600) { if (it / 60 < 30) argb(255, 255, 255) else argb(0, 0, 0) })
        val picture = render(recipe(straighten = 20.0), half)
        val leftEdgeWhiteRows = (0 until picture.height).count { red(picture[picture.width / 4, it]) > 200 }
        val rightEdgeWhiteRows = (0 until picture.height).count { red(picture[picture.width * 3 / 4, it]) > 200 }
        assertTrue("left $leftEdgeWhiteRows right $rightEdgeWhiteRows", rightEdgeWhiteRows > leftEdgeWhiteRows)
    }

    @Test
    fun `a smaller output is the same picture, smaller`() {
        val big = solidPhoto(40, 30, argb(10, 200, 90))
        val small = renderAt(recipe(), big, 8, 6)
        assertTrue(small.pixels.all { it == argb(10, 200, 90) })
    }

    @Test
    fun `a photo with alpha keeps its alpha and does not bleed hidden colour`() {
        val pixels = IntArray(4) { if (it % 2 == 0) argb(255, 0, 0) else argb(0, 255, 0, 0) }
        val photo = ArrayPixels(2, 2, pixels, hasAlpha = true)
        val picture = renderAt(recipe(), photo, 3, 3, PhotoRenderer.TRANSPARENT)
        for (pixel in picture.pixels) {
            if (pixel ushr 24 == 0) continue
            assertEquals("hidden green bled in", 0, green(pixel))
        }
    }
}
