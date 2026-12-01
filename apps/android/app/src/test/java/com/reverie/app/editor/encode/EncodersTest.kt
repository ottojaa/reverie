package com.reverie.app.editor.encode

import com.reverie.app.editor.render.argb
import com.reverie.app.editor.render.blue
import com.reverie.app.editor.render.green
import com.reverie.app.editor.render.red
import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test

class EncodersTest {
    /** Smooth colour with a hard edge and a diagonal stripe: the kinds of content that break a bad encoder. */
    private fun smoothPicture(width: Int, height: Int) = IntArray(width * height) { i ->
        argb(40 + 200 * (i % width) / width, 60 + 150 * (i / width) / height, 200 - 120 * (i % width) / width)
    }

    private fun testPicture(width: Int, height: Int) = IntArray(width * height) { i ->
        val x = i % width
        val y = i / width
        val stripe = (x + y) % 23 < 3
        when {
            x > width * 2 / 3 && y > height / 2 -> argb(250, 20, 20)
            stripe -> argb(20, 20, 30)
            else -> argb(40 + 200 * x / width, 60 + 150 * y / height, 200 - 120 * x / width)
        }
    }

    private fun feed(sink: com.reverie.app.editor.render.StripSink, pixels: IntArray, width: Int, height: Int) {
        var row = 0
        while (row < height) {
            val rows = minOf(16, height - row)
            sink.accept(row, rows, pixels.copyOfRange(row * width, (row + rows) * width))
            row += rows
        }
    }

    private fun jpeg(pixels: IntArray, width: Int, height: Int, quality: Int = 92): ByteArray {
        val bytes = ByteArrayOutputStream()
        val encoder = JpegStripEncoder(bytes, width, height, quality)
        feed(encoder, pixels, width, height)
        encoder.finish()
        return bytes.toByteArray()
    }

    @Test
    fun `a JPEG reads back as the same picture within the loss of quality 92`() {
        for ((width, height) in listOf(64 to 48, 37 to 21, 17 to 33, 1 to 1, 16 to 16, 200 to 100)) {
            val pixels = testPicture(width, height)
            val decoded = ReferenceDecoder.read(jpeg(pixels, width, height))
            assertNotNull("$width x $height does not decode", decoded)
            assertEquals(width, decoded!!.width)
            assertEquals(height, decoded.height)
            var total = 0L
            for (y in 0 until height) for (x in 0 until width) {
                val got = decoded.getRGB(x, y)
                val want = pixels[y * width + x]
                total += Math.abs(red(got) - red(want)) + Math.abs(green(got) - green(want)) + Math.abs(blue(got) - blue(want))
            }
            val meanError = total / (3.0 * width * height)
            // Hard edges and 4:2:0 chroma cost a little on tiny pictures; the smooth test below holds the tight bound.
            assertTrue("$width x $height mean error $meanError", meanError < 8.0)
        }
    }

    @Test
    fun `a smooth picture of any size comes back almost exactly`() {
        for ((width, height) in listOf(17 to 33, 33 to 17, 1 to 40, 40 to 1, 100 to 75)) {
            val pixels = smoothPicture(width, height)
            val decoded = ReferenceDecoder.read(jpeg(pixels, width, height))!!
            var worst = 0
            for (y in 0 until height) for (x in 0 until width) {
                val got = decoded.getRGB(x, y)
                val want = pixels[y * width + x]
                worst = maxOf(worst, Math.abs(red(got) - red(want)), Math.abs(green(got) - green(want)), Math.abs(blue(got) - blue(want)))
            }
            assertTrue("$width x $height worst error $worst", worst <= 8)
        }
    }

    @Test
    fun `a lower quality makes a smaller file`() {
        val pixels = testPicture(200, 120)
        assertTrue(jpeg(pixels, 200, 120, 40).size < jpeg(pixels, 200, 120, 92).size)
    }

    @Test
    fun `a flat grey JPEG stays grey`() {
        val pixels = IntArray(48 * 32) { argb(128, 128, 128) }
        val decoded = ReferenceDecoder.read(jpeg(pixels, 48, 32))
        assertEquals(128.0, red(decoded!!.getRGB(20, 10)).toDouble(), 2.0)
        assertEquals(128.0, blue(decoded.getRGB(20, 10)).toDouble(), 2.0)
    }

    @Test
    fun `a JPEG with transparent pixels lays them over white`() {
        val pixels = IntArray(32 * 32) { argb(0, 0, 0, 0) }
        val decoded = ReferenceDecoder.read(jpeg(pixels, 32, 32))
        assertEquals(255.0, red(decoded!!.getRGB(5, 5)).toDouble(), 2.0)
    }

    @Test
    fun `a PNG reads back exactly, alpha included`() {
        for ((width, height) in listOf(64 to 48, 5 to 3, 1 to 1, 130 to 37)) {
            val pixels = IntArray(width * height) { i -> testPicture(width, height)[i] and 0x00FFFFFF or ((i * 7 % 256) shl 24) }
            val bytes = ByteArrayOutputStream()
            val encoder = PngStripEncoder(bytes, width, height)
            feed(encoder, pixels, width, height)
            encoder.finish()
            val decoded = ReferenceDecoder.read(bytes.toByteArray())
            assertNotNull("$width x $height does not decode", decoded)
            for (y in 0 until height) for (x in 0 until width) assertEquals("($x,$y)", pixels[y * width + x], decoded!!.getRGB(x, y))
        }
    }

    @Test
    fun `strips out of order or an unfinished picture are refused`() {
        val encoder = JpegStripEncoder(ByteArrayOutputStream(), 16, 32)
        encoder.accept(0, 16, IntArray(16 * 16))
        val skipped = runCatching { encoder.accept(0, 16, IntArray(16 * 16)) }
        assertTrue(skipped.isFailure)
        assertTrue(runCatching { encoder.finish() }.isFailure)
    }
}

/**
 * The JDK's own image reader, as an independent check of what the encoders wrote. The unit tests compile against
 * android.jar, which has no `javax.imageio`, so it is reached by reflection; the test JVM has it at run time.
 */
object ReferenceDecoder {
    class Decoded(private val image: Any) {
        val width: Int = image.javaClass.getMethod("getWidth").invoke(image) as Int
        val height: Int = image.javaClass.getMethod("getHeight").invoke(image) as Int
        private val getRgb = image.javaClass.getMethod("getRGB", Int::class.javaPrimitiveType, Int::class.javaPrimitiveType)
        fun getRGB(x: Int, y: Int): Int = getRgb.invoke(image, x, y) as Int
    }

    fun read(bytes: ByteArray): Decoded? {
        val imageIo = Class.forName("javax.imageio.ImageIO")
        val image = imageIo.getMethod("read", java.io.InputStream::class.java).invoke(null, ByteArrayInputStream(bytes)) ?: return null
        return Decoded(image)
    }
}
