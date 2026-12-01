package com.reverie.app.editor.render

import com.reverie.app.editor.recipe.PhotoEditRecipe
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * Where the pixels of an edited photo come from.
 *
 * The *frame* is what the crop's fractions are measured against: the upright photo turned by the straighten angle
 * (its bounding box, so nothing is cut off), then by the quarter turns, then flipped. [width] and [height] are the
 * frame in source pixels.
 */
class FrameGeometry(
    private val recipe: PhotoEditRecipe,
    private val photo: PixelAccess,
) {
    private val uprightWidth = if (photo.orientation.swapsAxes) photo.height.toDouble() else photo.width.toDouble()
    private val uprightHeight = if (photo.orientation.swapsAxes) photo.width.toDouble() else photo.height.toDouble()

    private val radians = Math.toRadians(recipe.straightenDeg)
    private val boxWidth = uprightWidth * abs(cos(radians)) + uprightHeight * abs(sin(radians))
    private val boxHeight = uprightWidth * abs(sin(radians)) + uprightHeight * abs(cos(radians))
    private val oddTurns = recipe.quarterTurns % 2 == 1

    val width: Double = if (oddTurns) boxHeight else boxWidth
    val height: Double = if (oddTurns) boxWidth else boxHeight

    /** The size of the cropped result at one output pixel per source pixel. */
    val fullWidth: Int get() = (recipe.crop.width * width).roundToInt().coerceAtLeast(1)
    val fullHeight: Int get() = (recipe.crop.height * height).roundToInt().coerceAtLeast(1)

    /** The map from a source pixel (as stored) to the frame, in source pixels. */
    private fun sourceToFrame(): Affine {
        val upright = photo.orientation.toUpright(photo.width, photo.height)
        val tilted = upright
            .then(Affine.translate(-uprightWidth / 2, -uprightHeight / 2))
            .then(Affine.rotateClockwise(recipe.straightenDeg, 0.0, 0.0))
            .then(Affine.translate(boxWidth / 2, boxHeight / 2))
        return tilted.then(turns(recipe.quarterTurns)).then(flips())
    }

    private fun turns(quarterTurns: Int): Affine = when (quarterTurns) {
        1 -> Affine(0.0, -1.0, boxHeight, 1.0, 0.0, 0.0)
        2 -> Affine(-1.0, 0.0, boxWidth, 0.0, -1.0, boxHeight)
        3 -> Affine(0.0, 1.0, 0.0, -1.0, 0.0, boxWidth)
        else -> Affine.IDENTITY
    }

    private fun flips(): Affine {
        val horizontal = if (recipe.flipH) Affine(-1.0, 0.0, width, 0.0, 1.0, 0.0) else Affine.IDENTITY
        val vertical = if (recipe.flipV) Affine(1.0, 0.0, 0.0, 0.0, -1.0, height) else Affine.IDENTITY
        return horizontal.then(vertical)
    }

    /**
     * The map from a pixel of the [outputWidth] x [outputHeight] result back to the source pixel it shows. The crop
     * is stretched to the output size, so a smaller output is the same picture, smaller.
     */
    fun outputToSource(outputWidth: Int, outputHeight: Int): Affine {
        val crop = recipe.crop
        val cropWidth = crop.width * width
        val cropHeight = crop.height * height
        val toOutput = sourceToFrame()
            .then(Affine.translate(-crop.x * width, -crop.y * height))
            .then(Affine(outputWidth / cropWidth, 0.0, 0.0, 0.0, outputHeight / cropHeight, 0.0))
        return toOutput.invert()
    }
}
