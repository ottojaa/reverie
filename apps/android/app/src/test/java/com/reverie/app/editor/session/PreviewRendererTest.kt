package com.reverie.app.editor.session

import com.reverie.app.editor.recipe.PhotoEditCrop
import com.reverie.app.editor.recipe.PhotoEditFilter
import com.reverie.app.editor.recipe.PhotoEditFilterId
import com.reverie.app.editor.recipe.PhotoEditRecipe
import com.reverie.app.editor.render.knownPhoto
import com.reverie.app.editor.render.recipe
import com.reverie.app.editor.render.render
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class PreviewRendererTest {
    private val photo = knownPhoto(40, 30)

    @Test fun `the preview is what the renderer makes at the proxy's own size`() {
        val edited = RecipeEdits.setAdjust(
            recipe(quarterTurns = 1, crop = PhotoEditCrop(0.1, 0.1, 0.6, 0.8)), AdjustItem.CONTRAST, 40.0,
        )

        val preview = PreviewRenderer(photo).render(edited)
        val direct = render(edited, photo)

        assertEquals(direct.width to direct.height, preview.width to preview.height)
        assertTrue(direct.pixels.contentEquals(preview.pixels))
    }

    @Test fun `moving a slider does not touch the pictures already shown`() {
        val renderer = PreviewRenderer(photo)
        val first = renderer.render(PhotoEditRecipe.NONE)
        val brighter = renderer.render(RecipeEdits.setAdjust(PhotoEditRecipe.NONE, AdjustItem.EXPOSURE, 50.0))
        val again = renderer.render(PhotoEditRecipe.NONE)

        assertTrue(first.pixels.contentEquals(again.pixels))
        assertTrue(!first.pixels.contentEquals(brighter.pixels))
        assertTrue(first.pixels !== again.pixels)
    }

    /** A slider drag asks for a new colour pass many times a second; on the 1280 px proxy it must stay far under a frame budget of a phone. */
    @Test fun `a colour change on the full-size proxy is quick`() {
        val renderer = PreviewRenderer(knownPhoto(1280, 960))
        val heavy = listOf(
            AdjustItem.EXPOSURE to 30.0, AdjustItem.CONTRAST to 25.0, AdjustItem.HIGHLIGHTS to -40.0,
            AdjustItem.SHADOWS to 35.0, AdjustItem.SATURATION to 20.0, AdjustItem.WARMTH to 15.0, AdjustItem.VIGNETTE to 30.0,
        ).fold(PhotoEditRecipe.NONE.copy(filter = PhotoEditFilter(PhotoEditFilterId.DUSK, 0.8))) { recipe, (item, value) ->
            RecipeEdits.setAdjust(recipe, item, value)
        }
        renderer.render(heavy)
        val times = (1..30).map { step ->
            val start = System.nanoTime()
            renderer.render(RecipeEdits.setAdjust(heavy, AdjustItem.EXPOSURE, step.toDouble()))
            (System.nanoTime() - start) / 1_000_000.0
        }.sorted()

        println("Preview colour pass, 1280x960, all sliders and a filter: median ${times[times.size / 2]} ms, worst ${times.last()} ms")
        // Far above what it takes (the median is printed above); only a rewrite that redoes the geometry would reach it.
        assertTrue("A colour pass took ${times[times.size / 2]} ms", times[times.size / 2] < 250.0)
    }
}
