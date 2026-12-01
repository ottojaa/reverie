package com.reverie.app.editor.session

import com.reverie.app.editor.recipe.PhotoEditFilterId
import com.reverie.app.editor.render.ArrayPixels
import com.reverie.app.editor.render.ExifOrientation
import com.reverie.app.editor.render.argb
import com.reverie.app.editor.render.knownPhoto
import com.reverie.app.editor.render.solidPhoto
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class FilterThumbnailsTest {
    @Test fun `a downscale averages the block each pixel covers`() {
        val black = argb(0, 0, 0)
        val white = argb(255, 255, 255)
        val stripes = ArrayPixels(4, 2, intArrayOf(black, black, white, white, black, black, white, white))

        val small = FilterThumbnails.downscaled(stripes, 2)

        assertEquals(2 to 1, small.width to small.height)
        assertEquals(black, small.argb(0, 0))
        assertEquals(white, small.argb(1, 0))
    }

    @Test fun `a downscale keeps the orientation and never enlarges`() {
        val photo = knownPhoto(4, 3, ExifOrientation.ROTATE_90)

        val same = FilterThumbnails.downscaled(photo, 100)

        assertEquals(4 to 3, same.width to same.height)
        assertEquals(ExifOrientation.ROTATE_90, same.orientation)
        assertEquals(photo.argb(2, 1), same.argb(2, 1))
    }

    @Test fun `the middle square of a wide picture is as tall as it`() {
        val crop = FilterThumbnails.middleSquare(solidPhoto(400, 200, 0))

        assertEquals(0.25, crop.x, 1e-9)
        assertEquals(0.5, crop.width, 1e-9)
        assertEquals(1.0, crop.height, 1e-9)
    }

    @Test fun `there is a tile for no filter and one for each filter, and the filters change the picture`() {
        val photo = knownPhoto(64, 48)

        val tiles = FilterThumbnails.render(photo)

        assertEquals(1 + PhotoEditFilterId.entries.size, tiles.size)
        val plain = tiles.getValue(null)
        assertEquals(plain.width, plain.height)
        PhotoEditFilterId.entries.forEach { id ->
            assertNotEquals("$id looks like no filter", plain.pixels.toList(), tiles.getValue(id).pixels.toList())
        }
        assertTrue(tiles.values.all { it.width == it.height })
    }
}
