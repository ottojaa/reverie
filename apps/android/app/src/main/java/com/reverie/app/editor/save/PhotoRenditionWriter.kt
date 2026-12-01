package com.reverie.app.editor.save

import com.reverie.app.editor.android.BitmapRegionSource
import com.reverie.app.editor.android.ExifCopier
import com.reverie.app.editor.encode.JpegStripEncoder
import com.reverie.app.editor.encode.PngStripEncoder
import com.reverie.app.editor.recipe.PhotoEditRecipe
import com.reverie.app.editor.render.MappedPixels
import com.reverie.app.editor.render.PhotoRenderer
import com.reverie.app.editor.render.StripSink
import java.io.File
import java.io.FileOutputStream
import java.io.OutputStream

/** The file a save made and what the server needs to know about it. */
data class Rendition(val file: File, val mimeType: String, val width: Int, val height: Int) {
    val extension: String get() = if (mimeType == PhotoRenditionWriter.PNG) "png" else "jpg"
}

/**
 * Renders a recipe at full resolution into a file, without ever holding the photo or the result in memory: the photo
 * is spooled to a mapped file once, then rendered 16 rows at a time into a strip encoder that writes as it goes.
 */
object PhotoRenditionWriter {
    const val PNG = "image/png"
    const val JPEG = "image/jpeg"

    /** PNG stays PNG; a JPEG, HEIC or anything else becomes a JPEG. */
    fun mimeTypeFor(originalMimeType: String): String = if (originalMimeType == PNG) PNG else JPEG

    /**
     * Writes the rendition of [source] (a file of [originalMimeType]) under [workDir]. [onProgress] hears the
     * percentage of the rendering that is done; [checkCancelled] runs between strips and may throw to stop.
     */
    fun write(
        source: File,
        originalMimeType: String,
        recipe: PhotoEditRecipe,
        workDir: File,
        onProgress: (percent: Int) -> Unit = {},
        checkCancelled: () -> Unit = {},
    ): Rendition {
        val mimeType = mimeTypeFor(originalMimeType)
        val output = File(workDir, "rendition")
        val (width, height) = BitmapRegionSource.open(source, originalMimeType).use { region ->
            MappedPixels.spool(region, File(workDir, "spool")).use { pixels ->
                val (w, h) = PhotoRenderer.fullSize(recipe, pixels)
                FileOutputStream(output).buffered().use { stream ->
                    renderTo(recipe, pixels, w, h, mimeType, stream, onProgress, checkCancelled)
                }
                w to h
            }
        }
        File(workDir, "spool").delete()
        ExifCopier.copy(source, output, width, height)
        return Rendition(output, mimeType, width, height)
    }

    private fun renderTo(
        recipe: PhotoEditRecipe,
        pixels: MappedPixels,
        width: Int,
        height: Int,
        mimeType: String,
        stream: OutputStream,
        onProgress: (Int) -> Unit,
        checkCancelled: () -> Unit,
    ) {
        val png = mimeType == PNG
        val (encoder, finish) = encoderFor(png, stream, width, height)
        var lastPercent = -1
        val reporting = StripSink { firstRow, rowCount, argb ->
            encoder.accept(firstRow, rowCount, argb)
            val percent = (firstRow + rowCount) * 100 / height
            if (percent != lastPercent) {
                lastPercent = percent
                onProgress(percent)
            }
        }
        val outside = if (png) PhotoRenderer.TRANSPARENT else PhotoRenderer.OPAQUE_BLACK
        PhotoRenderer.render(recipe, pixels, width, height, outside, reporting, checkCancelled)
        finish()
    }

    /** The strip encoder for the format, and the call that completes the file once every strip is in. */
    private fun encoderFor(png: Boolean, stream: OutputStream, width: Int, height: Int): Pair<StripSink, () -> Unit> =
        if (png) {
            PngStripEncoder(stream, width, height).let { it to it::finish }
        } else {
            JpegStripEncoder(stream, width, height).let { it to it::finish }
        }
}
