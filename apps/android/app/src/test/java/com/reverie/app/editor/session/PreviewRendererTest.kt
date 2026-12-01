package com.reverie.app.editor.session

import com.reverie.app.editor.recipe.PhotoEditCrop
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
}
