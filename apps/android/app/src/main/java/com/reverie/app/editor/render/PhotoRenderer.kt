package com.reverie.app.editor.render

import com.reverie.app.editor.recipe.PhotoEditRecipe

/**
 * The one renderer: `(recipe, photo) -> pixels`. The live preview runs it on a screen-sized proxy and the save runs
 * it on the full-size photo, so the saved file looks like what the preview showed. It has two halves, so the
 * preview can redo only the second while a slider moves:
 *
 *  1. [resample]: crop, straighten, turn and flip, through one inverse map from output pixel to source pixel.
 *  2. [ColorPipeline]: the light and colour sliders and the filter, pixel by pixel.
 */
object PhotoRenderer {
    const val STRIP_ROWS = 16

    const val OPAQUE_BLACK = 0xFF000000.toInt()
    const val TRANSPARENT = 0

    /** The size of the full-resolution result: the crop at one output pixel per source pixel. */
    fun fullSize(recipe: PhotoEditRecipe, photo: PixelAccess): Pair<Int, Int> =
        FrameGeometry(recipe, photo).let { it.fullWidth to it.fullHeight }

    /**
     * The geometry half for one band of rows. [outside] fills what the crop shows beyond the photo (the corners
     * a tilt leaves empty): [OPAQUE_BLACK] for a JPEG, [TRANSPARENT] for a PNG.
     */
    fun resample(
        recipe: PhotoEditRecipe,
        photo: PixelAccess,
        outputWidth: Int,
        outputHeight: Int,
        firstRow: Int,
        rowCount: Int,
        outside: Int,
        out: IntArray,
    ) {
        val inverse = FrameGeometry(recipe, photo).outputToSource(outputWidth, outputHeight)
        Resampler.fill(photo, inverse, outputWidth, firstRow, rowCount, outside, out)
    }

    /**
     * Renders the whole picture at [outputWidth] x [outputHeight], [STRIP_ROWS] rows at a time, into [sink]. Only one
     * strip is ever in memory. [checkCancelled] runs between strips; let it throw to stop.
     */
    fun render(
        recipe: PhotoEditRecipe,
        photo: PixelAccess,
        outputWidth: Int,
        outputHeight: Int,
        outside: Int,
        sink: StripSink,
        checkCancelled: () -> Unit = {},
    ) {
        val inverse = FrameGeometry(recipe, photo).outputToSource(outputWidth, outputHeight)
        val color = ColorPipeline(recipe.adjust, recipe.filter)
        val strip = IntArray(outputWidth * minOf(STRIP_ROWS, outputHeight))
        var firstRow = 0
        while (firstRow < outputHeight) {
            checkCancelled()
            val rows = minOf(STRIP_ROWS, outputHeight - firstRow)
            Resampler.fill(photo, inverse, outputWidth, firstRow, rows, outside, strip)
            color.apply(strip, firstRow, rows, outputWidth, outputHeight)
            sink.accept(firstRow, rows, strip)
            firstRow += rows
        }
    }
}
