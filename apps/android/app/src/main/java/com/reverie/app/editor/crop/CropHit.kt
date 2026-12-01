package com.reverie.app.editor.crop

import com.reverie.app.editor.recipe.PhotoEditCrop
import kotlin.math.abs

/** What a finger put down on the crop picks up: a handle, or the whole rectangle to move it. */
sealed interface CropHit {
    data object Move : CropHit
    data class Handle(val handle: CropHandle) : CropHit

    companion object {
        /**
         * The thing at ([x], [y]) in a picture of [width] x [height] px, with a [slop] px reach around each handle, or
         * null when the touch is outside the crop. Corners win over edges, and edges over the inside, so a small crop
         * can still be grown from its border.
         */
        fun at(crop: PhotoEditCrop, x: Float, y: Float, width: Float, height: Float, slop: Float): CropHit? {
            val left = (crop.x * width).toFloat()
            val right = ((crop.x + crop.width) * width).toFloat()
            val top = (crop.y * height).toFloat()
            val bottom = ((crop.y + crop.height) * height).toFloat()
            val nearLeft = abs(x - left) <= slop
            val nearRight = abs(x - right) <= slop
            val nearTop = abs(y - top) <= slop
            val nearBottom = abs(y - bottom) <= slop
            val withinX = x in (left - slop)..(right + slop)
            val withinY = y in (top - slop)..(bottom + slop)
            val handle = when {
                nearLeft && nearTop -> CropHandle.TOP_LEFT
                nearRight && nearTop -> CropHandle.TOP_RIGHT
                nearLeft && nearBottom -> CropHandle.BOTTOM_LEFT
                nearRight && nearBottom -> CropHandle.BOTTOM_RIGHT
                nearTop && withinX -> CropHandle.TOP
                nearBottom && withinX -> CropHandle.BOTTOM
                nearLeft && withinY -> CropHandle.LEFT
                nearRight && withinY -> CropHandle.RIGHT
                else -> null
            }
            if (handle != null) return Handle(handle)
            return if (x in left..right && y in top..bottom) Move else null
        }
    }
}
