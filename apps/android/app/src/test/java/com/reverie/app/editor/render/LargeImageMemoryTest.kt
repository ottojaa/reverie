package com.reverie.app.editor.render

import com.reverie.app.editor.encode.JpegStripEncoder
import com.reverie.app.editor.encode.PngStripEncoder
import com.reverie.app.editor.recipe.PhotoEditAdjust
import com.reverie.app.editor.recipe.PhotoEditCrop
import com.reverie.app.editor.recipe.PhotoEditFilter
import com.reverie.app.editor.recipe.PhotoEditFilterId
import java.io.File
import java.io.OutputStream
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * A 48 MP photo (8000 x 6000, ~192 MB as ARGB) is saved with the worst tilt the editor allows, a quarter turn and a
 * flip. The save is: spool the original once, then render 16-row strips straight into the encoder. The only buffers
 * that can grow with the photo are the decoded band and the strip, so those are what is measured: every `decode`
 * call and every strip the encoder is handed.
 */
class LargeImageMemoryTest {
    private val width = 8000
    private val height = 6000

    /** A photo that exists only as a formula, so the test needs no 48 MP file. */
    private inner class ProceduralPhoto : RegionSource {
        override val width = this@LargeImageMemoryTest.width
        override val height = this@LargeImageMemoryTest.height
        var largestDecodeBytes = 0L
        var decodes = 0
        var rowsDecoded = 0L

        override fun decode(left: Int, top: Int, right: Int, bottom: Int): IntArray {
            decodes++
            rowsDecoded += bottom - top
            val out = IntArray((right - left) * (bottom - top))
            largestDecodeBytes = maxOf(largestDecodeBytes, out.size.toLong() * Int.SIZE_BYTES)
            var i = 0
            for (y in top until bottom) for (x in left until right) out[i++] = colorAt(x, y)
            return out
        }
    }

    private fun colorAt(x: Int, y: Int) = argb(x * 255 / 7999, y * 255 / 5999, (x + y) % 256)

    private class CountingSink : OutputStream() {
        var bytes = 0L
        var head = ByteArray(0)
        var last2 = 0
        override fun write(b: Int) {
            bytes++
            last2 = (last2 shl 8 or (b and 0xFF)) and 0xFFFF
        }
        override fun write(b: ByteArray, off: Int, len: Int) {
            if (bytes == 0L) head = b.copyOfRange(off, off + minOf(len, 700))
            bytes += len
            if (len >= 2) last2 = (b[off + len - 2].toInt() and 0xFF shl 8) or (b[off + len - 1].toInt() and 0xFF)
        }
    }

    private val tilted = recipe(
        quarterTurns = 1,
        flipH = true,
        straighten = 45.0,
        crop = PhotoEditCrop(0.25, 0.25, 0.5, 0.5),
        adjust = PhotoEditAdjust(exposure = 15.0, contrast = 20.0, saturation = 10.0, vignette = 30.0),
        filter = PhotoEditFilter(PhotoEditFilterId.FILM, 0.6),
    )

    @Test
    fun `saving a 48 MP photo at 45 degrees holds one band and one strip and nothing more`() {
        val photo = ProceduralPhoto()
        val spoolFile = File.createTempFile("spool", ".argb")
        val timings = StringBuilder()
        try {
            val bands = mutableListOf<Pair<Int, Int>>()
            val spoolStart = System.nanoTime()
            MappedPixels.spool(photo, spoolFile) { top, bottom -> bands += top to bottom }.use { spooled ->
                val spoolMs = (System.nanoTime() - spoolStart) / 1_000_000

                val (outWidth, outHeight) = PhotoRenderer.fullSize(tilted, spooled)
                val output = CountingSink()
                val encoder = JpegStripEncoder(output, outWidth, outHeight, 92)
                var largestStripInts = 0
                var stripCount = 0
                var rows = 0
                val sink = StripSink { firstRow, rowCount, argb ->
                    assertEquals("strips arrive in order", rows, firstRow)
                    rows += rowCount
                    stripCount++
                    largestStripInts = maxOf(largestStripInts, argb.size)
                    encoder.accept(firstRow, rowCount, argb)
                }
                val encodeStart = System.nanoTime()
                PhotoRenderer.render(tilted, spooled, outWidth, outHeight, PhotoRenderer.OPAQUE_BLACK, sink)
                encoder.finish()
                val encodeMs = (System.nanoTime() - encodeStart) / 1_000_000

                assertEquals(outHeight, rows)
                assertEquals("every source row decoded exactly once", height.toLong(), photo.rowsDecoded)
                assertTrue("band of ${photo.largestDecodeBytes} bytes", photo.largestDecodeBytes <= MappedPixels.BAND_BYTES)
                assertTrue("more than one band was needed", bands.size > 1)
                assertTrue(
                    "strip of $largestStripInts ints for a $outWidth px wide picture",
                    largestStripInts <= outWidth * PhotoRenderer.STRIP_ROWS,
                )
                assertTrue("the encoder wrote a JPEG", output.head[0] == 0xFF.toByte() && output.head[1] == 0xD8.toByte())
                assertEquals("the JPEG ends with its end marker", 0xFFD9, output.last2)

                timings.append("source ${width}x$height (${width.toLong() * height / 1_000_000} MP), output ${outWidth}x$outHeight\n")
                timings.append("spool: $spoolMs ms in ${bands.size} bands, largest decode ${photo.largestDecodeBytes / 1024 / 1024} MiB\n")
                timings.append("render + JPEG encode: $encodeMs ms in $stripCount strips of at most $largestStripInts ints, ${output.bytes / 1024} KiB written\n")
            }
        } finally {
            spoolFile.delete()
        }
        println(timings)
        File("build/reports").mkdirs()
        File("build/reports/editor-large-image.txt").writeText(timings.toString())
    }

    @Test
    fun `a PNG of a large tilted photo streams the same way`() {
        val photo = ProceduralPhoto()
        val spoolFile = File.createTempFile("spool", ".argb")
        try {
            MappedPixels.spool(photo, spoolFile).use { spooled ->
                val png = recipe(straighten = -30.0, crop = PhotoEditCrop(0.4, 0.4, 0.2, 0.2))
                val (outWidth, outHeight) = PhotoRenderer.fullSize(png, spooled)
                val output = CountingSink()
                val encoder = PngStripEncoder(output, outWidth, outHeight)
                PhotoRenderer.render(png, spooled, outWidth, outHeight, PhotoRenderer.TRANSPARENT, StripSink(encoder::accept))
                encoder.finish()
                assertTrue(output.bytes > 0)
                assertEquals(0x89, output.head[0].toInt() and 0xFF)
            }
        } finally {
            spoolFile.delete()
        }
    }

    @Test
    fun `the spool hands back exactly the pixels it was given`() {
        val small = object : RegionSource {
            override val width = 37
            override val height = 29
            override fun decode(left: Int, top: Int, right: Int, bottom: Int) =
                IntArray((right - left) * (bottom - top)) { i -> colorAt(left + i % (right - left), top + i / (right - left)) }
        }
        val spoolFile = File.createTempFile("spool", ".argb")
        try {
            // A tiny band size forces many bands, so the seams are exercised.
            MappedPixels.spool(small, spoolFile, bandBytes = 37 * 4 * 3).use { spooled ->
                for (y in 0 until 29) for (x in 0 until 37) assertEquals("($x,$y)", colorAt(x, y), spooled.argb(x, y))
            }
        } finally {
            spoolFile.delete()
        }
    }
}
