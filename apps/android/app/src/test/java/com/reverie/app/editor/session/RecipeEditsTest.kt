package com.reverie.app.editor.session

import com.reverie.app.editor.crop.CropBounds
import com.reverie.app.editor.recipe.PhotoEditCrop
import com.reverie.app.editor.recipe.PhotoEditFilterId
import com.reverie.app.editor.recipe.PhotoEditRecipe
import com.reverie.app.editor.recipe.PhotoEditRecipeJson
import com.reverie.app.editor.render.ExifOrientation
import com.reverie.app.editor.render.Picture
import com.reverie.app.editor.render.knownPhoto
import com.reverie.app.editor.render.recipe
import com.reverie.app.editor.render.render
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RecipeEditsTest {
    private val photo = knownPhoto(4, 3)

    /** The picture as it looks after a clockwise quarter turn. */
    private fun turnedClockwise(p: Picture) = Picture(p.height, p.width, IntArray(p.pixels.size)).also { out ->
        for (x in 0 until out.width) for (y in 0 until out.height) out.pixels[y * out.width + x] = p[y, p.height - 1 - x]
    }

    private fun assertSame(expected: Picture, actual: Picture) {
        assertEquals(expected.width to expected.height, actual.width to actual.height)
        assertTrue("The pictures differ", expected.pixels.contentEquals(actual.pixels))
    }

    @Test fun `rotate turns the picture clockwise on screen, with or without flips and from any turn`() {
        val crop = PhotoEditCrop(0.25, 0.0, 0.5, 1.0)
        for (turns in 0..3) for (flipH in listOf(false, true)) for (flipV in listOf(false, true)) {
            val before = recipe(quarterTurns = turns, flipH = flipH, flipV = flipV, crop = crop)
            assertSame(turnedClockwise(render(before, photo)), render(RecipeEdits.rotate(before), photo))
        }
    }

    @Test fun `flips mirror the cropped picture`() {
        val before = recipe(crop = PhotoEditCrop(0.25, 0.0, 0.5, 1.0), quarterTurns = 1)
        val picture = render(before, photo)

        val horizontal = render(RecipeEdits.flipHorizontal(before), photo)
        val vertical = render(RecipeEdits.flipVertical(before), photo)

        for (x in 0 until picture.width) for (y in 0 until picture.height) {
            assertEquals(picture[picture.width - 1 - x, y], horizontal[x, y])
            assertEquals(picture[x, picture.height - 1 - y], vertical[x, y])
        }
    }

    @Test fun `moving a slider clears the enhance mark and keeps the others`() {
        val enhanced = recipe().copy(autoEnhance = true)

        val moved = RecipeEdits.setAdjust(enhanced, AdjustItem.WARMTH, 30.0)

        assertEquals(30.0, moved.adjust.warmth, 0.0)
        assertFalse(moved.autoEnhance)
        assertEquals(0.0, RecipeEdits.resetAdjust(moved, AdjustItem.WARMTH).adjust.warmth, 0.0)
    }

    @Test fun `a slider stays within its range`() {
        assertEquals(100.0, RecipeEdits.setAdjust(recipe(), AdjustItem.EXPOSURE, 400.0).adjust.exposure, 0.0)
        assertEquals(-100.0, RecipeEdits.setAdjust(recipe(), AdjustItem.TINT, -400.0).adjust.tint, 0.0)
    }

    @Test fun `a filter starts at full strength, keeps its strength when picked again, and clears`() {
        val vivid = RecipeEdits.setFilter(recipe(), PhotoEditFilterId.VIVID)
        assertEquals(1.0, vivid.filter?.strength ?: -1.0, 0.0)

        val softer = RecipeEdits.setFilterStrength(vivid, 0.4)
        assertEquals(0.4, RecipeEdits.setFilter(softer, PhotoEditFilterId.VIVID).filter?.strength ?: -1.0, 0.0)
        assertEquals(1.0, RecipeEdits.setFilter(softer, PhotoEditFilterId.WARM).filter?.strength ?: -1.0, 0.0)
        assertNull(RecipeEdits.setFilter(softer, null).filter)
    }

    @Test fun `straightening keeps the crop inside the photo`() {
        val big = knownPhoto(400, 300)
        for (degrees in listOf(5.0, -17.0, 30.0, 45.0, -45.0)) {
            val straightened = RecipeEdits.setStraighten(PhotoEditRecipe.NONE, big, degrees)

            assertTrue("Crop leaves the photo at $degrees", CropBounds(straightened, big).contains(straightened.crop))
            assertEquals(degrees, straightened.straightenDeg, 0.0)
        }
    }

    @Test fun `straightening keeps the shape of the crop it started with`() {
        val big = knownPhoto(400, 300)
        val straightened = RecipeEdits.setStraighten(PhotoEditRecipe.NONE, big, 12.0)

        // The whole 4:3 picture was kept, so the straightened crop is still 4:3.
        assertEquals(4.0 / 3.0, CropBounds(straightened, big).pixelAspect(straightened.crop), 0.01)
        assertTrue(straightened.crop.width < 1.0)
    }

    @Test fun `straightening back to zero lets the crop grow no further than it was`() {
        val big = knownPhoto(400, 300)
        val tilted = RecipeEdits.setStraighten(PhotoEditRecipe.NONE, big, 20.0)
        val levelled = RecipeEdits.setStraighten(tilted, big, 0.0)

        assertTrue(CropBounds(levelled, big).contains(levelled.crop))
        assertEquals(tilted.crop.width * CropBounds(tilted, big).frameWidth, levelled.crop.width * CropBounds(levelled, big).frameWidth, 1.0)
    }

    @Test fun `the crop tool's reset puts back the crop, the tilt, the turns and the flips but not the colours`() {
        val edited = recipe(quarterTurns = 1, flipH = true, straighten = 10.0, crop = PhotoEditCrop(0.1, 0.1, 0.5, 0.5))
            .let { RecipeEdits.setAdjust(it, AdjustItem.EXPOSURE, 20.0) }

        val reset = RecipeEdits.resetCrop(edited)

        assertEquals(PhotoEditCrop.FULL, reset.crop)
        assertEquals(0, reset.quarterTurns)
        assertFalse(reset.flipH)
        assertEquals(0.0, reset.straightenDeg, 0.0)
        assertEquals(20.0, reset.adjust.exposure, 0.0)
    }

    @Test fun `a photo stored sideways is turned upright before the crop is measured`() {
        val sideways = knownPhoto(4, 3, ExifOrientation.ROTATE_90)
        // Upright it is 3 wide and 4 tall.
        assertEquals(3.0 / 4.0, CropBounds(PhotoEditRecipe.NONE, sideways).frameAspect, 1e-9)
    }

    @Test fun `a crop on any edge can be turned and flipped and still be saved`() {
        val sizes = (1..99).map { it / 100.0 }
        for (w in sizes) for (h in sizes) {
            val edges = listOf(
                PhotoEditCrop(1.0 - w, 1.0 - h, w, h), PhotoEditCrop(0.0, 1.0 - h, w, h),
                PhotoEditCrop(1.0 - w, 0.0, w, h), PhotoEditCrop(0.0, 0.0, w, h),
            )
            for (crop in edges) {
                val recipe = PhotoEditRecipe.NONE.copy(crop = crop)
                for (edited in listOf(RecipeEdits.rotate(recipe), RecipeEdits.flipHorizontal(recipe), RecipeEdits.flipVertical(recipe))) {
                    PhotoEditRecipeJson.encode(edited)
                }
            }
        }
    }

    @Test fun `a clamped crop stays inside the frame`() {
        assertEquals(PhotoEditCrop(0.0, 0.5, 0.25, 0.5), PhotoEditCrop(-5.5e-17, 0.5, 0.25, 0.75).clamped())
    }
}
