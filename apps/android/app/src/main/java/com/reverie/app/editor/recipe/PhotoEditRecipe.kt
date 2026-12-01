package com.reverie.app.editor.recipe

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/**
 * What an edit does to a photo, kept beside the untouched original so the edit can be reopened and changed.
 * Mirrors `PhotoEditRecipeSchema` in `libs/shared` (recipe version 1); the fixture file the Zod tests read is
 * decoded into these classes by a test, so the two cannot drift apart.
 *
 * The frame is the original rotated by [straightenDeg] (its bounding box, so no pixels are cut), then turned by
 * [quarterTurns] clockwise, then flipped. [crop] is the part of that frame that is kept.
 */
@Serializable
data class PhotoEditRecipe(
    val version: Int,
    val crop: PhotoEditCrop = PhotoEditCrop.FULL,
    @SerialName("straighten_deg") val straightenDeg: Double = 0.0,
    @SerialName("quarter_turns") val quarterTurns: Int = 0,
    @SerialName("flip_h") val flipH: Boolean = false,
    @SerialName("flip_v") val flipV: Boolean = false,
    val adjust: PhotoEditAdjust = PhotoEditAdjust(),
    val filter: PhotoEditFilter? = null,
    @SerialName("auto_enhance") val autoEnhance: Boolean = false,
) {
    companion object {
        const val VERSION = 1
        val NONE = PhotoEditRecipe(version = VERSION)
    }
}

/** The kept part of the frame as fractions (0..1) of it, measured from its top left corner. */
@Serializable
data class PhotoEditCrop(val x: Double, val y: Double, val width: Double, val height: Double) {
    /**
     * The crop with every fraction pulled back inside the frame. Turning and flipping compute `1 - y - height`, which
     * for an edge crop can come out a few 1e-17 below zero; the server rejects that.
     */
    fun clamped(): PhotoEditCrop {
        val cx = x.coerceIn(0.0, 1.0)
        val cy = y.coerceIn(0.0, 1.0)
        return PhotoEditCrop(cx, cy, width.coerceIn(0.0, 1.0 - cx), height.coerceIn(0.0, 1.0 - cy))
    }

    companion object {
        val FULL = PhotoEditCrop(0.0, 0.0, 1.0, 1.0)
    }
}

/** The light and colour sliders, each -100..100; 0 changes nothing. */
@Serializable
data class PhotoEditAdjust(
    val exposure: Double = 0.0,
    val brightness: Double = 0.0,
    val contrast: Double = 0.0,
    val highlights: Double = 0.0,
    val shadows: Double = 0.0,
    val whites: Double = 0.0,
    val blacks: Double = 0.0,
    val saturation: Double = 0.0,
    val warmth: Double = 0.0,
    val tint: Double = 0.0,
    val vignette: Double = 0.0,
) {
    val isNeutral: Boolean get() = this == PhotoEditAdjust()
}

@Serializable
data class PhotoEditFilter(val id: PhotoEditFilterId, val strength: Double)

/** The filters the editor offers; the wire names are the ids of `PHOTO_EDIT_FILTER_IDS`. */
@Serializable
enum class PhotoEditFilterId {
    @SerialName("vivid") VIVID,
    @SerialName("warm") WARM,
    @SerialName("cool") COOL,
    @SerialName("dusk") DUSK,
    @SerialName("fade") FADE,
    @SerialName("film") FILM,
    @SerialName("mono") MONO,
    @SerialName("noir") NOIR,
}
