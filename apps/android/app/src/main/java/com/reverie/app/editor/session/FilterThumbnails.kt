package com.reverie.app.editor.session

import com.reverie.app.editor.crop.CropBounds
import com.reverie.app.editor.recipe.PhotoEditCrop
import com.reverie.app.editor.recipe.PhotoEditFilter
import com.reverie.app.editor.recipe.PhotoEditFilterId
import com.reverie.app.editor.recipe.PhotoEditRecipe
import com.reverie.app.editor.render.ArrayPixels
import com.reverie.app.editor.render.PixelAccess
import kotlin.math.max
import kotlin.math.roundToInt

/** The tiles of the Filters tab, drawn from the photo itself. */
object FilterThumbnails {
    const val TILE_PX = 128

    /** The middle square of [photo], once as it is (the key null) and once through each filter at full strength. */
    fun render(photo: PixelAccess): Map<PhotoEditFilterId?, PreviewImage> {
        val small = downscaled(photo, TILE_PX * 2)
        val middle = middleSquare(small)
        val looks = listOf<PhotoEditFilterId?>(null) + PhotoEditFilterId.entries
        return looks.associateWith { id ->
            val filter = id?.let { PhotoEditFilter(it, 1.0) }
            PreviewRenderer(small).render(PhotoEditRecipe.NONE.copy(crop = middle, filter = filter))
        }
    }

    /** The crop that keeps the biggest square about the centre of the upright picture. */
    internal fun middleSquare(photo: PixelAccess): PhotoEditCrop {
        val aspect = CropBounds(PhotoEditRecipe.NONE, photo).frameAspect
        if (aspect >= 1.0) return PhotoEditCrop((1 - 1 / aspect) / 2, 0.0, 1 / aspect, 1.0)
        return PhotoEditCrop(0.0, (1 - aspect) / 2, 1.0, aspect)
    }

    /**
     * [photo] at no more than [longEdge] on its longer side, each new pixel the average of the block it covers. The
     * pixels stay as stored, with the same orientation.
     */
    fun downscaled(photo: PixelAccess, longEdge: Int): ArrayPixels {
        val scale = longEdge.toDouble() / max(photo.width, photo.height)
        if (scale >= 1.0) return copyOf(photo)
        val width = (photo.width * scale).roundToInt().coerceAtLeast(1)
        val height = (photo.height * scale).roundToInt().coerceAtLeast(1)
        val pixels = IntArray(width * height) { i -> averageOf(photo, i % width, i / width, width, height) }
        return ArrayPixels(width, height, pixels, photo.orientation, photo.hasAlpha)
    }

    private fun copyOf(photo: PixelAccess) = ArrayPixels(
        photo.width, photo.height,
        IntArray(photo.width * photo.height) { photo.argb(it % photo.width, it / photo.width) },
        photo.orientation, photo.hasAlpha,
    )

    private fun averageOf(photo: PixelAccess, x: Int, y: Int, width: Int, height: Int): Int {
        val left = x * photo.width / width
        val right = max(left + 1, (x + 1) * photo.width / width)
        val top = y * photo.height / height
        val bottom = max(top + 1, (y + 1) * photo.height / height)
        var a = 0; var r = 0; var g = 0; var b = 0
        for (sy in top until bottom) for (sx in left until right) {
            val p = photo.argb(sx, sy)
            a += p ushr 24; r += (p shr 16) and 0xFF; g += (p shr 8) and 0xFF; b += p and 0xFF
        }
        val n = (right - left) * (bottom - top)
        return ((a / n) shl 24) or ((r / n) shl 16) or ((g / n) shl 8) or (b / n)
    }
}
