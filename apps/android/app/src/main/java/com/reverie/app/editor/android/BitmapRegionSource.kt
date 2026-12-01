package com.reverie.app.editor.android

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapRegionDecoder
import android.graphics.Rect
import androidx.exifinterface.media.ExifInterface
import com.reverie.app.editor.render.ExifOrientation
import com.reverie.app.editor.render.RegionSource
import java.io.File

/**
 * A photo on disk read a band of rows at a time through [BitmapRegionDecoder], so only the band is ever decoded.
 * Pixels come out as stored; [orientation] (from the file's EXIF) says how to turn them upright.
 */
class BitmapRegionSource private constructor(
    private val decoder: BitmapRegionDecoder,
    override val orientation: ExifOrientation,
    override val hasAlpha: Boolean,
) : RegionSource, AutoCloseable {
    override val width: Int = decoder.width
    override val height: Int = decoder.height

    override fun decode(left: Int, top: Int, right: Int, bottom: Int): IntArray {
        val options = BitmapFactory.Options().apply { inPreferredConfig = Bitmap.Config.ARGB_8888 }
        val bitmap = decoder.decodeRegion(Rect(left, top, right, bottom), options)
            ?: throw PhotoUnreadableException("Could not decode part of the photo: $top")
        val w = right - left
        val h = bottom - top
        check(bitmap.width == w && bitmap.height == h) { "The decoder returned a different size: " + bitmap.width }
        val pixels = IntArray(w * h)
        bitmap.getPixels(pixels, 0, w, 0, 0, w, h)
        bitmap.recycle()
        return pixels
    }

    override fun close() = decoder.recycle()

    companion object {
        /** Opens [file]. Throws [PhotoUnreadableException] for a file the platform cannot decode in regions. */
        fun open(file: File, mimeType: String): BitmapRegionSource {
            val decoder = try {
                @Suppress("DEPRECATION")
                BitmapRegionDecoder.newInstance(file.path, false)
            } catch (e: Exception) {
                throw PhotoUnreadableException("This kind of photo cannot be edited: $mimeType", e)
            } ?: throw PhotoUnreadableException("This kind of photo cannot be edited: $mimeType")
            return BitmapRegionSource(decoder, readOrientation(file), hasAlpha = hasAlpha(decoder, mimeType))
        }

        /**
         * Whether the photo has transparency: asked of a decoded pixel, because an opaque WebP or HEIF would otherwise be
         * blended the slow way. A JPEG or HEIC never has any; if nothing can be decoded the type decides.
         */
        private fun hasAlpha(decoder: BitmapRegionDecoder, mimeType: String): Boolean {
            if (mimeType == JPEG || mimeType == HEIC) return false
            val options = BitmapFactory.Options().apply { inPreferredConfig = Bitmap.Config.ARGB_8888 }
            val probe = try {
                decoder.decodeRegion(Rect(0, 0, 1, 1), options)
            } catch (e: Exception) {
                null
            } ?: return true
            return probe.hasAlpha().also { probe.recycle() }
        }

        /** The EXIF orientation of [file]; an unreadable or missing tag means upright. */
        fun readOrientation(file: File): ExifOrientation = try {
            ExifOrientation.fromTag(
                ExifInterface(file.path).getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL),
            )
        } catch (e: Exception) {
            ExifOrientation.NORMAL
        }

        private const val JPEG = "image/jpeg"
        private const val HEIC = "image/heic"
    }
}

/** The photo cannot be opened for editing (a format the platform cannot decode, or a damaged file). */
class PhotoUnreadableException(message: String, cause: Throwable? = null) : Exception(message, cause)
