package com.reverie.app.editor.session

import com.reverie.app.editor.recipe.PhotoEditAdjust
import com.reverie.app.editor.recipe.PhotoEditRecipe
import com.reverie.app.editor.render.ColorPipeline
import com.reverie.app.editor.render.PhotoRenderer
import com.reverie.app.editor.render.PixelAccess

/** A rendered preview: straight ARGB, [width] x [height]. */
class PreviewImage(val width: Int, val height: Int, val pixels: IntArray)

/**
 * Renders the live preview from the screen-sized proxy with the same [PhotoRenderer] steps the save uses. A slider
 * only changes the colours, so the geometry half (crop, tilt, turns, flips) is kept from the last render and only the
 * colour half runs again: that is what keeps a slider drag responsive.
 *
 * Not for concurrent use; the editor renders one preview at a time.
 */
class PreviewRenderer(private val proxy: PixelAccess) {
    private var geometryKey: PhotoEditRecipe? = null
    private var geometry: PreviewImage? = null

    @Synchronized
    fun render(recipe: PhotoEditRecipe): PreviewImage {
        val base = geometryOf(recipe)
        val pixels = base.pixels.copyOf()
        ColorPipeline(recipe.adjust, recipe.filter).apply(pixels, 0, base.height, base.width, base.height)
        return PreviewImage(base.width, base.height, pixels)
    }

    private fun geometryOf(recipe: PhotoEditRecipe): PreviewImage {
        val key = recipe.copy(adjust = PhotoEditAdjust(), filter = null, autoEnhance = false)
        geometry?.takeIf { key == geometryKey }?.let { return it }
        val (width, height) = PhotoRenderer.fullSize(key, proxy)
        val pixels = IntArray(width * height)
        val outside = if (proxy.hasAlpha) PhotoRenderer.TRANSPARENT else PhotoRenderer.OPAQUE_BLACK
        PhotoRenderer.resample(key, proxy, width, height, 0, height, outside, pixels)
        return PreviewImage(width, height, pixels).also {
            geometryKey = key
            geometry = it
        }
    }
}
