package com.reverie.app.editor.crop

import com.reverie.app.editor.recipe.PhotoEditCrop
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class CropHitTest {
    // A 400 x 300 picture with the crop from (100, 75) to (300, 225).
    private val crop = PhotoEditCrop(0.25, 0.25, 0.5, 0.5)

    private fun hit(x: Float, y: Float) = CropHit.at(crop, x, y, 400f, 300f, slop = 20f)

    @Test fun `a touch near a corner picks that corner`() {
        assertEquals(CropHit.Handle(CropHandle.TOP_LEFT), hit(108f, 70f))
        assertEquals(CropHit.Handle(CropHandle.BOTTOM_RIGHT), hit(310f, 235f))
    }

    @Test fun `a touch near the middle of an edge picks that edge`() {
        assertEquals(CropHit.Handle(CropHandle.TOP), hit(200f, 80f))
        assertEquals(CropHit.Handle(CropHandle.LEFT), hit(95f, 150f))
        assertEquals(CropHit.Handle(CropHandle.RIGHT), hit(305f, 150f))
        assertEquals(CropHit.Handle(CropHandle.BOTTOM), hit(200f, 220f))
    }

    @Test fun `a touch inside moves the crop and one far outside picks nothing`() {
        assertEquals(CropHit.Move, hit(200f, 150f))
        assertNull(hit(20f, 20f))
        assertNull(hit(200f, 280f))
    }

    @Test fun `a touch outside the border but within reach still picks the edge`() {
        assertEquals(CropHit.Handle(CropHandle.TOP), hit(200f, 60f))
    }
}
