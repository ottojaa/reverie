package com.reverie.app.editor.android

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import com.reverie.app.editor.render.ArrayPixels
import java.io.File
import kotlin.math.max
import kotlin.math.roundToInt

/** A screen-sized copy of a photo, in memory, that the live preview and the filter thumbnails render from. */
object PreviewProxy {
    /** The longest edge of the proxy: enough for a phone screen, small enough to re-render while a slider moves. */
    const val LONG_EDGE = 1280

    /**
     * Decodes [file] at no more than [longEdge] pixels on its longest edge (power-of-two subsampling first, then an
     * exact resize). The pixels stay as stored; the proxy carries the file's EXIF orientation.
     */
    fun load(file: File, mimeType: String, longEdge: Int = LONG_EDGE): ArrayPixels {
        val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
        BitmapFactory.decodeFile(file.path, bounds)
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
            throw PhotoUnreadableException("This kind of photo cannot be edited: $mimeType")
        }
        val options = BitmapFactory.Options().apply {
            inSampleSize = sampleSizeFor(max(bounds.outWidth, bounds.outHeight), longEdge)
            inPreferredConfig = Bitmap.Config.ARGB_8888
        }
        val decoded = BitmapFactory.decodeFile(file.path, options)
            ?: throw PhotoUnreadableException("Could not decode the photo: $mimeType")
        val bitmap = fitted(decoded, longEdge)
        val pixels = IntArray(bitmap.width * bitmap.height)
        bitmap.getPixels(pixels, 0, bitmap.width, 0, 0, bitmap.width, bitmap.height)
        val proxy = ArrayPixels(
            width = bitmap.width,
            height = bitmap.height,
            pixels = pixels,
            orientation = BitmapRegionSource.readOrientation(file),
            hasAlpha = bitmap.hasAlpha() && mimeType != "image/jpeg",
        )
        bitmap.recycle()
        return proxy
    }

    /** The largest power of two that keeps the decoded long edge at [target] or more. */
    internal fun sampleSizeFor(longEdge: Int, target: Int): Int {
        var sample = 1
        while (longEdge / (sample * 2) >= target) sample *= 2
        return sample
    }

    private fun fitted(bitmap: Bitmap, longEdge: Int): Bitmap {
        val longest = max(bitmap.width, bitmap.height)
        if (longest <= longEdge) return bitmap
        val scale = longEdge.toDouble() / longest
        val scaled = Bitmap.createScaledBitmap(
            bitmap,
            (bitmap.width * scale).roundToInt().coerceAtLeast(1),
            (bitmap.height * scale).roundToInt().coerceAtLeast(1),
            true,
        )
        if (scaled !== bitmap) bitmap.recycle()
        return scaled
    }
}
