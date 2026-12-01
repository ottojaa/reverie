package com.reverie.app.editor.render

import java.io.File
import java.io.RandomAccessFile
import java.nio.IntBuffer
import java.nio.channels.FileChannel

/**
 * The full-size photo parked in a file and read back through a memory map, so a 50 MP photo costs the heap nothing:
 * the operating system's page cache holds what is in use and gives the rest back.
 *
 * Reading a rotated photo samples all over the source, so the source must be random access. The compressed file is
 * not (a JPEG is read from its top for every region), so the photo is decoded once, top to bottom, in bands.
 */
class MappedPixels private constructor(
    override val width: Int,
    override val height: Int,
    override val orientation: ExifOrientation,
    override val hasAlpha: Boolean,
    private val pixels: IntBuffer,
    private val file: RandomAccessFile,
) : PixelAccess, AutoCloseable {

    override fun argb(x: Int, y: Int): Int = pixels.get(y * width + x)

    override fun close() = file.close()

    companion object {
        /** The most memory one decoded band may take. Fewer, taller bands mean fewer passes over a JPEG's rows. */
        const val BAND_BYTES = 40 * 1024 * 1024

        /** Decodes [source] into [spoolFile] and maps it. [onBand] sees each band's rectangle, for tests and progress. */
        fun spool(
            source: RegionSource,
            spoolFile: File,
            bandBytes: Int = BAND_BYTES,
            onBand: (top: Int, bottom: Int) -> Unit = { _, _ -> },
        ): MappedPixels {
            val totalBytes = source.width.toLong() * source.height * Int.SIZE_BYTES
            check(totalBytes <= Int.MAX_VALUE) { "Photo is too large to map: " + totalBytes }
            val file = RandomAccessFile(spoolFile, "rw")
            val map = file.channel.map(FileChannel.MapMode.READ_WRITE, 0, totalBytes)
            val pixels = map.asIntBuffer()
            val rowsPerBand = (bandBytes / (source.width * Int.SIZE_BYTES)).coerceAtLeast(1)
            var top = 0
            while (top < source.height) {
                val bottom = minOf(top + rowsPerBand, source.height)
                onBand(top, bottom)
                pixels.position(top * source.width)
                pixels.put(source.decode(0, top, source.width, bottom))
                top = bottom
            }
            return MappedPixels(source.width, source.height, source.orientation, source.hasAlpha, pixels, file)
        }
    }
}
