package com.reverie.app.editor.render

import com.reverie.app.editor.recipe.PhotoEditAdjust
import com.reverie.app.editor.recipe.PhotoEditFilter

private const val LUMA_RED = 0.299f
private const val LUMA_GREEN = 0.587f
private const val LUMA_BLUE = 0.114f
private const val WARMTH_RANGE = 0.18f
private const val TINT_RANGE = 0.15f
private const val VIGNETTE_RANGE = 0.85f

/** A 3x3 colour matrix: saturation about the luma, then a gain per channel. Row-major. */
private fun balance(saturation: Float, red: Float, green: Float, blue: Float): FloatArray {
    fun row(gain: Float, selfRow: Int) = FloatArray(3) { column ->
        val luma = floatArrayOf(LUMA_RED, LUMA_GREEN, LUMA_BLUE)[column]
        gain * ((1f - saturation) * luma + if (column == selfRow) saturation else 0f)
    }
    return row(red, 0) + row(green, 1) + row(blue, 2)
}

/**
 * The light and colour half of the renderer: the sliders and the filter applied to pixels, in place. It reads only
 * the recipe's `adjust` and `filter`, so a preview of any size and the full-size save produce the same look.
 *
 * Order: tone curve, saturation/warmth/tint, filter (blended by its strength), vignette.
 */
class ColorPipeline(adjust: PhotoEditAdjust, filter: PhotoEditFilter?) {
    private val tone = ToneCurve.build(adjust)
    private val hasTone = ToneCurve.build(PhotoEditAdjust()).let { !it.contentEquals(tone) }
    private val matrix = balance(
        saturation = 1f + adjust.saturation.toFloat() / 100f,
        red = 1f + WARMTH_RANGE * adjust.warmth.toFloat() / 100f + 0.04f * adjust.tint.toFloat() / 100f,
        green = 1f + 0.02f * adjust.warmth.toFloat() / 100f - TINT_RANGE * adjust.tint.toFloat() / 100f,
        blue = 1f - WARMTH_RANGE * adjust.warmth.toFloat() / 100f + 0.04f * adjust.tint.toFloat() / 100f,
    )
    private val hasMatrix = adjust.saturation != 0.0 || adjust.warmth != 0.0 || adjust.tint != 0.0
    private val vignette = adjust.vignette.toFloat() / 100f

    private val look = filter?.takeIf { it.strength > 0.0 }?.let { FilterLook.of(it.id) }
    private val strength = filter?.strength?.toFloat() ?: 0f
    private val lookMatrix = look?.let { balance(it.saturation, it.red, it.green, it.blue) }
    private val lookCurve = look?.let { filterLook -> FloatArray(256) { filterLook.curve(it / 255f).coerceIn(0f, 1f) } }

    /** True when the pixels come out as they went in. */
    val isIdentity: Boolean get() = !hasTone && !hasMatrix && look == null && vignette == 0f

    /**
     * Grades [rowCount] rows of an [outputWidth] x [outputHeight] picture held in [argb], the first of which is
     * row [firstRow]. The rows are needed only for the vignette, which is measured from the picture's centre.
     */
    fun apply(argb: IntArray, firstRow: Int, rowCount: Int, outputWidth: Int, outputHeight: Int) {
        if (isIdentity) return
        val columnDistance = FloatArray(outputWidth) { x -> squared((x + 0.5f) / outputWidth * 2f - 1f) }
        val rgb = FloatArray(3)
        for (row in 0 until rowCount) {
            val rowDistance = squared((firstRow + row + 0.5f) / outputHeight * 2f - 1f)
            for (x in 0 until outputWidth) {
                val index = row * outputWidth + x
                val pixel = argb[index]
                gradePixel(pixel, rgb)
                val factor = vignetteFactor((columnDistance[x] + rowDistance) / 2f)
                argb[index] = (pixel and ALPHA_MASK) or
                    (toByte(rgb[0] * factor) shl 16) or (toByte(rgb[1] * factor) shl 8) or toByte(rgb[2] * factor)
            }
        }
    }

    private fun gradePixel(pixel: Int, rgb: FloatArray) {
        var r = tone[(pixel shr 16) and 0xFF]
        var g = tone[(pixel shr 8) and 0xFF]
        var b = tone[pixel and 0xFF]
        if (hasMatrix) {
            mix(matrix, r, g, b, rgb)
            r = rgb[0]; g = rgb[1]; b = rgb[2]
        }
        if (lookMatrix != null && lookCurve != null) {
            mix(lookMatrix, r, g, b, rgb)
            r += (lookCurve[index(rgb[0])] - r) * strength
            g += (lookCurve[index(rgb[1])] - g) * strength
            b += (lookCurve[index(rgb[2])] - b) * strength
        }
        rgb[0] = r; rgb[1] = g; rgb[2] = b
    }

    /** `out = m * (r, g, b)`, each channel clamped to 0..1. Writes into [out] so a pixel allocates nothing. */
    private fun mix(m: FloatArray, r: Float, g: Float, b: Float, out: FloatArray) {
        out[0] = (m[0] * r + m[1] * g + m[2] * b).coerceIn(0f, 1f)
        out[1] = (m[3] * r + m[4] * g + m[5] * b).coerceIn(0f, 1f)
        out[2] = (m[6] * r + m[7] * g + m[8] * b).coerceIn(0f, 1f)
    }

    /** Positive vignette darkens towards the corners, negative lightens them; the centre is never touched. */
    private fun vignetteFactor(distance: Float): Float =
        1f - vignette * VIGNETTE_RANGE * smoothstep(0.2f, 1f, distance)

    private fun index(value: Float) = (value * 255f + 0.5f).toInt().coerceIn(0, 255)
    private fun toByte(value: Float) = (value * 255f + 0.5f).toInt().coerceIn(0, 255)
    private fun squared(value: Float) = value * value

    private companion object {
        const val ALPHA_MASK = 0xFF shl 24
    }
}
