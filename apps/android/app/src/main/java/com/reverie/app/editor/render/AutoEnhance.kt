package com.reverie.app.editor.render

import com.reverie.app.editor.recipe.PhotoEditAdjust
import kotlin.math.roundToInt

/**
 * One-tap enhance: picks slider values from the photo's histogram. Pure integer maths on a fixed 256 px summary of
 * the photo, so the same photo always gives the same sliders, and the result is plain sliders the user can move.
 */
object AutoEnhance {
    const val SUMMARY_SIDE = 256
    private const val TARGET_MEAN = 0.46
    private const val TARGET_SPREAD = 0.92
    private const val TARGET_SATURATION = 0.35

    fun adjustFor(photo: PixelAccess): PhotoEditAdjust {
        val summary = summarise(photo)
        val stats = Stats.of(summary)
        return PhotoEditAdjust(
            exposure = limit((TARGET_MEAN - stats.mean) * 120, -40, 40),
            contrast = limit((TARGET_SPREAD - (stats.high - stats.low)) * 150, -20, 40),
            highlights = -limit((stats.brightShare - 0.05) * 200, 0, 40),
            shadows = limit((stats.darkShare - 0.15) * 200, 0, 40),
            whites = limit((0.97 - stats.high) * 300, 0, 30),
            blacks = -limit(stats.low * 300, 0, 30),
            saturation = limit((TARGET_SATURATION - stats.saturation) * 100, 0, 25),
        )
    }

    private fun limit(value: Double, min: Int, max: Int): Double = value.roundToInt().coerceIn(min, max).toDouble()

    /** The photo averaged down to at most [SUMMARY_SIDE] pixels on its long side, opaque pixels in row order. */
    private fun summarise(photo: PixelAccess): IntArray {
        val scale = maxOf(photo.width, photo.height).toDouble() / SUMMARY_SIDE
        val width = if (scale <= 1.0) photo.width else (photo.width / scale).toInt().coerceAtLeast(1)
        val height = if (scale <= 1.0) photo.height else (photo.height / scale).toInt().coerceAtLeast(1)
        return IntArray(width * height) { index ->
            val x = index % width
            val y = index / width
            averageBlock(photo, x * photo.width / width, (x + 1) * photo.width / width, y * photo.height / height, (y + 1) * photo.height / height)
        }
    }

    private fun averageBlock(photo: PixelAccess, left: Int, right: Int, top: Int, bottom: Int): Int {
        var red = 0L
        var green = 0L
        var blue = 0L
        var count = 0
        for (y in top until maxOf(bottom, top + 1)) {
            for (x in left until maxOf(right, left + 1)) {
                val pixel = photo.argb(x, y)
                red += (pixel shr 16) and 0xFF
                green += (pixel shr 8) and 0xFF
                blue += pixel and 0xFF
                count++
            }
        }
        return (0xFF shl 24) or ((red / count).toInt() shl 16) or ((green / count).toInt() shl 8) or (blue / count).toInt()
    }

    /** Luma mean, the 1st and 99th percentile, the share of very dark and very bright pixels, mean saturation. */
    private class Stats(
        val mean: Double,
        val low: Double,
        val high: Double,
        val darkShare: Double,
        val brightShare: Double,
        val saturation: Double,
    ) {
        companion object {
            fun of(pixels: IntArray): Stats {
                val histogram = IntArray(256)
                var lumaSum = 0L
                var saturationSum = 0.0
                for (pixel in pixels) {
                    val r = (pixel shr 16) and 0xFF
                    val g = (pixel shr 8) and 0xFF
                    val b = pixel and 0xFF
                    val luma = (299 * r + 587 * g + 114 * b) / 1000
                    histogram[luma]++
                    lumaSum += luma
                    val top = maxOf(r, g, b)
                    saturationSum += if (top == 0) 0.0 else (top - minOf(r, g, b)).toDouble() / top
                }
                val total = pixels.size.toDouble()
                return Stats(
                    mean = lumaSum / total / 255.0,
                    low = percentile(histogram, pixels.size, 0.01),
                    high = percentile(histogram, pixels.size, 0.99),
                    darkShare = histogram.take(38).sum() / total,
                    brightShare = histogram.drop(230).sum() / total,
                    saturation = saturationSum / total,
                )
            }

            private fun percentile(histogram: IntArray, total: Int, fraction: Double): Double {
                var seen = 0
                for (level in histogram.indices) {
                    seen += histogram[level]
                    if (seen >= total * fraction) return level / 255.0
                }
                return 1.0
            }
        }
    }
}
