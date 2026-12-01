package com.reverie.app.editor.crop

import com.reverie.app.editor.recipe.PhotoEditCrop
import com.reverie.app.editor.recipe.PhotoEditRecipe
import com.reverie.app.editor.render.knownPhoto
import com.reverie.app.editor.render.recipe
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CropMathTest {
    private val photo = knownPhoto(400, 300)
    private val level = CropBounds(PhotoEditRecipe.NONE, photo)
    private val half = PhotoEditCrop(0.25, 0.25, 0.5, 0.5)

    @Test fun `a level photo fills its frame`() {
        assertTrue(level.contains(PhotoEditCrop.FULL))
        assertEquals(400.0 / 300.0, level.frameAspect, 1e-9)
    }

    @Test fun `a tilted photo leaves empty corners in its frame`() {
        val tilted = CropBounds(recipe(straighten = 30.0), photo)

        assertFalse(tilted.contains(PhotoEditCrop.FULL))
        assertTrue(tilted.contains(PhotoEditCrop(0.4, 0.4, 0.2, 0.2)))
    }

    @Test fun `dragging a free edge moves only that edge`() {
        val moved = CropMath.resize(level, half, CropHandle.RIGHT, 0.1, 0.3, lock = null)

        assertEquals(0.25, moved.x, 1e-9)
        assertEquals(0.25, moved.y, 1e-9)
        assertEquals(0.6, moved.width, 1e-9)
        assertEquals(0.5, moved.height, 1e-9)
    }

    @Test fun `an edge stops at the frame and at the smallest size`() {
        assertEquals(1.0, CropMath.resize(level, half, CropHandle.RIGHT, 5.0, 0.0, null).let { it.x + it.width }, 1e-9)
        assertEquals(CropMath.MIN_SIDE, CropMath.resize(level, half, CropHandle.LEFT, 5.0, 0.0, null).width, 1e-9)
    }

    @Test fun `a locked corner keeps the pixel aspect`() {
        // 0.3 of 400 px wide, 0.4 of 300 px tall: a 120 px square with room to grow.
        val square = PhotoEditCrop(0.1, 0.1, 0.3, 0.4)
        val dragged = CropMath.resize(level, square, CropHandle.BOTTOM_RIGHT, 0.1, 0.02, lock = 1.0)

        assertEquals(1.0, level.pixelAspect(dragged), 1e-6)
        assertTrue(dragged.width > square.width)
        // The opposite corner stays where it was.
        assertEquals(square.x, dragged.x, 1e-9)
        assertEquals(square.y, dragged.y, 1e-9)
    }

    @Test fun `a locked edge grows the other side about the middle`() {
        val square = PhotoEditCrop(0.1, 0.1, 0.3, 0.4)
        val dragged = CropMath.resize(level, square, CropHandle.RIGHT, 0.04, 0.0, lock = 1.0)

        assertEquals(1.0, level.pixelAspect(dragged), 1e-6)
        assertEquals(square.y + square.height / 2, dragged.y + dragged.height / 2, 1e-9)
    }

    @Test fun `moving stays inside the frame`() {
        val moved = CropMath.move(level, half, 5.0, -5.0)

        assertEquals(0.5, moved.x, 1e-9)
        assertEquals(0.0, moved.y, 1e-9)
        assertEquals(half.width, moved.width, 1e-9)
    }

    @Test fun `moving a crop towards a tilted photo's empty corner slides along the edge`() {
        val tilted = CropBounds(recipe(straighten = 30.0), photo)
        val start = PhotoEditCrop(0.4, 0.4, 0.2, 0.2)

        val moved = CropMath.move(tilted, start, 0.5, 0.0)

        assertTrue(tilted.contains(moved))
        assertTrue(moved.x > start.x)
    }

    @Test fun `fitting an aspect gives the largest crop of that shape`() {
        val wide = CropMath.fitAspect(level, half, 16.0 / 9.0)

        assertEquals(16.0 / 9.0, level.pixelAspect(wide), 1e-6)
        assertEquals(1.0, wide.width, 1e-9)
        assertTrue(level.contains(wide))
        val tall = CropMath.fitAspect(level, half, 9.0 / 16.0)
        assertEquals(1.0, tall.height, 1e-9)
    }

    @Test fun `fitting an aspect to a tilted photo stays inside it`() {
        val tilted = CropBounds(recipe(straighten = 25.0), photo)

        val fitted = CropMath.fitAspect(tilted, PhotoEditCrop(0.3, 0.3, 0.4, 0.4), 1.0)

        assertTrue(tilted.contains(fitted))
        assertEquals(1.0, tilted.pixelAspect(fitted), 1e-6)
    }

    @Test fun `a quarter turn swaps the frame's shape`() {
        assertEquals(300.0 / 400.0, CropBounds(recipe(quarterTurns = 1), photo).frameAspect, 1e-9)
    }
}
