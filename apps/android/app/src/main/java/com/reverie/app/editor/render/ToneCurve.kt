package com.reverie.app.editor.render

import com.reverie.app.editor.recipe.PhotoEditAdjust
import kotlin.math.pow

internal fun smoothstep(edge0: Float, edge1: Float, x: Float): Float {
    val t = ((x - edge0) / (edge1 - edge0)).coerceIn(0f, 1f)
    return t * t * (3f - 2f * t)
}

private fun toLinear(c: Float): Float = if (c <= 0.04045f) c / 12.92f else ((c + 0.055f) / 1.055f).pow(2.4f)

private fun toSrgb(c: Float): Float = if (c <= 0.0031308f) c * 12.92f else 1.055f * c.pow(1f / 2.4f) - 0.055f

/**
 * The seven light sliders as one curve over a channel value, 256 entries of 0..1 indexed by the 8-bit value. Doing
 * the sliders as a table means a pixel costs one lookup per channel however many sliders are moved.
 *
 * Exposure works in linear light (plus 100 doubles twice); brightness bends the midtones and keeps black and white
 * where they are; contrast pivots on mid grey; the four regional sliders add to the dark or bright end of the range.
 */
internal object ToneCurve {
    fun build(adjust: PhotoEditAdjust): FloatArray =
        FloatArray(256) { index -> map(index / 255f, adjust).coerceIn(0f, 1f) }

    private fun map(value: Float, adjust: PhotoEditAdjust): Float {
        var t = toSrgb(toLinear(value) * 2f.pow((adjust.exposure / 100.0 * 2.0).toFloat()))
        t = t.coerceIn(0f, 1f).pow(2f.pow((-adjust.brightness / 100.0).toFloat()))
        t = 0.5f + (t - 0.5f) * 2f.pow((adjust.contrast / 100.0).toFloat())
        t = t.coerceIn(0f, 1f)
        val highlights = adjust.highlights.toFloat() / 100f * 0.30f * smoothstep(0.35f, 0.85f, t)
        val shadows = adjust.shadows.toFloat() / 100f * 0.30f * (1f - smoothstep(0.15f, 0.65f, t))
        val whites = adjust.whites.toFloat() / 100f * 0.25f * smoothstep(0.70f, 1.00f, t)
        val blacks = adjust.blacks.toFloat() / 100f * 0.25f * (1f - smoothstep(0.00f, 0.30f, t))
        return t + highlights + shadows + whites + blacks
    }
}
