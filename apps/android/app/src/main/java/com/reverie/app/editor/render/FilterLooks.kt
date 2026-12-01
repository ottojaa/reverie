package com.reverie.app.editor.render

import com.reverie.app.editor.recipe.PhotoEditFilterId

/**
 * A filter is a colour balance (saturation, then a gain per channel) followed by a curve on each channel. The
 * renderer blends the result with the unfiltered pixel by the filter's strength.
 */
internal class FilterLook(
    val saturation: Float,
    val red: Float = 1f,
    val green: Float = 1f,
    val blue: Float = 1f,
    val curve: (Float) -> Float = { it },
) {
    companion object {
        private fun lift(black: Float, white: Float): (Float) -> Float = { black + it * (white - black) }

        /** Mixes a smooth S-curve into the value by [amount]: more contrast in the midtones. */
        private fun contrast(amount: Float, then: (Float) -> Float = { it }): (Float) -> Float = {
            then(it * (1f - amount) + smoothstep(0f, 1f, it) * amount)
        }

        fun of(id: PhotoEditFilterId): FilterLook = when (id) {
            PhotoEditFilterId.VIVID -> FilterLook(saturation = 1.35f, curve = contrast(0.25f))
            PhotoEditFilterId.WARM -> FilterLook(saturation = 1.05f, red = 1.10f, green = 1.02f, blue = 0.88f)
            PhotoEditFilterId.COOL -> FilterLook(saturation = 1.0f, red = 0.90f, blue = 1.10f)
            PhotoEditFilterId.DUSK -> FilterLook(
                saturation = 0.9f, red = 1.06f, green = 0.94f, blue = 1.10f, curve = contrast(0.10f, lift(0.04f, 0.96f)),
            )
            PhotoEditFilterId.FADE -> FilterLook(saturation = 0.8f, curve = lift(0.10f, 0.95f))
            PhotoEditFilterId.FILM -> FilterLook(
                saturation = 0.9f, red = 1.05f, blue = 0.94f, curve = contrast(0.20f, lift(0.04f, 0.97f)),
            )
            PhotoEditFilterId.MONO -> FilterLook(saturation = 0f, curve = contrast(0.15f))
            PhotoEditFilterId.NOIR -> FilterLook(
                saturation = 0f, curve = contrast(0.60f) { ((it - 0.08f) / 0.90f).coerceIn(0f, 1f) },
            )
        }
    }
}
