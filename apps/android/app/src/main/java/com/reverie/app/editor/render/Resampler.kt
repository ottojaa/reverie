package com.reverie.app.editor.render

import kotlin.math.abs
import kotlin.math.floor

/** Reads a photo along an [Affine] map with bilinear filtering. */
internal object Resampler {
    /** Pixel centres land within this of a whole pixel when the map is an exact turn or flip; those read exactly. */
    private const val SNAP = 1e-6
    private const val WEIGHT_STEPS = 256

    /**
     * Fills [rowCount] rows of the output, starting at row [firstRow], with the photo as seen through [inverse]
     * (output pixel to source pixel). Pixels that map outside the photo become [outside].
     */
    fun fill(
        photo: PixelAccess,
        inverse: Affine,
        outputWidth: Int,
        firstRow: Int,
        rowCount: Int,
        outside: Int,
        out: IntArray,
    ) {
        for (row in 0 until rowCount) {
            val centreY = firstRow + row + 0.5
            var sourceX = inverse.mapX(0.5, centreY)
            var sourceY = inverse.mapY(0.5, centreY)
            for (x in 0 until outputWidth) {
                out[row * outputWidth + x] = sample(photo, sourceX, sourceY, outside)
                sourceX += inverse.a
                sourceY += inverse.d
            }
        }
    }

    private fun sample(photo: PixelAccess, sourceX: Double, sourceY: Double, outside: Int): Int {
        if (sourceX < 0.0 || sourceY < 0.0 || sourceX >= photo.width || sourceY >= photo.height) return outside
        val fx = snap(sourceX - 0.5)
        val fy = snap(sourceY - 0.5)
        val left = floor(fx).toInt()
        val top = floor(fy).toInt()
        val wx = ((fx - left) * WEIGHT_STEPS).toInt()
        val wy = ((fy - top) * WEIGHT_STEPS).toInt()
        val x0 = left.coerceAtLeast(0)
        val y0 = top.coerceAtLeast(0)
        val x1 = (left + 1).coerceAtMost(photo.width - 1)
        val y1 = (top + 1).coerceAtMost(photo.height - 1)
        val p00 = photo.argb(x0, y0)
        if (wx == 0 && wy == 0) return p00
        val p10 = photo.argb(x1, y0)
        val p01 = photo.argb(x0, y1)
        val p11 = photo.argb(x1, y1)
        return if (photo.hasAlpha) blendWithAlpha(p00, p10, p01, p11, wx, wy) else blendOpaque(p00, p10, p01, p11, wx, wy)
    }

    private fun snap(value: Double): Double {
        val nearest = Math.rint(value)
        return if (abs(value - nearest) < SNAP) nearest else value
    }

    private fun blendOpaque(p00: Int, p10: Int, p01: Int, p11: Int, wx: Int, wy: Int): Int =
        (0xFF shl 24) or
            (channel(p00, p10, p01, p11, wx, wy, 16) shl 16) or
            (channel(p00, p10, p01, p11, wx, wy, 8) shl 8) or
            channel(p00, p10, p01, p11, wx, wy, 0)

    private fun channel(p00: Int, p10: Int, p01: Int, p11: Int, wx: Int, wy: Int, shift: Int): Int {
        val top = ((p00 shr shift) and 0xFF) * (WEIGHT_STEPS - wx) + ((p10 shr shift) and 0xFF) * wx
        val bottom = ((p01 shr shift) and 0xFF) * (WEIGHT_STEPS - wx) + ((p11 shr shift) and 0xFF) * wx
        return (top * (WEIGHT_STEPS - wy) + bottom * wy + HALF) shr (2 * WEIGHT_BITS)
    }

    /** Colours are weighted by their alpha, so a transparent pixel's hidden colour does not bleed into its neighbours. */
    private fun blendWithAlpha(p00: Int, p10: Int, p01: Int, p11: Int, wx: Int, wy: Int): Int {
        // Each pixel's weight times its alpha; no arrays, because this runs for every pixel of a full-size save.
        val a00 = ((WEIGHT_STEPS - wx) * (WEIGHT_STEPS - wy)).toLong() * (p00 ushr 24)
        val a10 = (wx * (WEIGHT_STEPS - wy)).toLong() * (p10 ushr 24)
        val a01 = ((WEIGHT_STEPS - wx) * wy).toLong() * (p01 ushr 24)
        val a11 = (wx * wy).toLong() * (p11 ushr 24)
        val alphaSum = a00 + a10 + a01 + a11
        if (alphaSum == 0L) return 0
        val alpha = ((alphaSum + HALF) shr (2 * WEIGHT_BITS)).toInt() shl 24
        return alpha or
            (weighted(a00, a10, a01, a11, p00, p10, p01, p11, alphaSum, 16) shl 16) or
            (weighted(a00, a10, a01, a11, p00, p10, p01, p11, alphaSum, 8) shl 8) or
            weighted(a00, a10, a01, a11, p00, p10, p01, p11, alphaSum, 0)
    }

    @Suppress("LongParameterList")
    private fun weighted(
        a00: Long, a10: Long, a01: Long, a11: Long, p00: Int, p10: Int, p01: Int, p11: Int, alphaSum: Long, shift: Int,
    ): Int {
        val sum = a00 * ((p00 shr shift) and 0xFF) + a10 * ((p10 shr shift) and 0xFF) +
            a01 * ((p01 shr shift) and 0xFF) + a11 * ((p11 shr shift) and 0xFF)
        return ((sum + alphaSum / 2) / alphaSum).toInt()
    }

    private const val WEIGHT_BITS = 8
    private const val HALF = 1 shl (2 * WEIGHT_BITS - 1)
}
