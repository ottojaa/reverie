package com.reverie.app.editor.crop

import com.reverie.app.editor.recipe.PhotoEditCrop
import com.reverie.app.editor.recipe.PhotoEditRecipe
import com.reverie.app.editor.render.FrameGeometry
import com.reverie.app.editor.render.PixelAccess

/**
 * Where a crop may be: the frame the crop is measured against, and the picture inside it. A tilted photo leaves empty
 * corners in its frame, and the editor keeps the crop out of them, so a crop never shows what is not in the photo.
 *
 * Built for one recipe's geometry (straighten, turns and flips; the crop and the colours do not matter).
 */
class CropBounds(recipe: PhotoEditRecipe, private val photo: PixelAccess) {
    private val geometry = FrameGeometry(recipe.copy(crop = PhotoEditCrop.FULL), photo)
    private val frameToSource = geometry.outputToSource(GRID, GRID)

    /** The frame's width and height in photo pixels. */
    val frameWidth: Double = geometry.width
    val frameHeight: Double = geometry.height

    /** Width over height of the frame, in pixels. */
    val frameAspect: Double get() = frameWidth / frameHeight

    /** True when every corner of [crop] lies in the photo (a thousandth of a pixel of tolerance for float rounding). */
    fun contains(crop: PhotoEditCrop): Boolean {
        val right = crop.x + crop.width
        val bottom = crop.y + crop.height
        return pointIn(crop.x, crop.y) && pointIn(right, crop.y) && pointIn(crop.x, bottom) && pointIn(right, bottom)
    }

    private fun pointIn(fx: Double, fy: Double): Boolean {
        val sx = frameToSource.mapX(fx * GRID, fy * GRID)
        val sy = frameToSource.mapY(fx * GRID, fy * GRID)
        return sx >= -TOLERANCE && sy >= -TOLERANCE && sx <= photo.width + TOLERANCE && sy <= photo.height + TOLERANCE
    }

    /** The crop's width over its height in pixels. */
    fun pixelAspect(crop: PhotoEditCrop): Double = crop.width * frameWidth / (crop.height * frameHeight)

    private companion object {
        /** Output size used to read the map in fractions of the frame; any size gives the same fractions. */
        const val GRID = 1000
        const val TOLERANCE = 1e-3
    }
}
