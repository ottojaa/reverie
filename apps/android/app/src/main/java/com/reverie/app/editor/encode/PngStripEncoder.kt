package com.reverie.app.editor.encode

import com.reverie.app.editor.render.StripSink
import java.io.ByteArrayOutputStream
import java.io.OutputStream
import java.util.zip.CRC32
import java.util.zip.Deflater

/**
 * A PNG encoder that takes the picture in bands of rows and compresses as it goes, so it never holds the picture.
 * Always 8-bit RGBA (an opaque photo costs almost nothing extra once compressed, and a tilted one needs the alpha
 * for the corners it leaves empty). Each row uses the "Sub" filter.
 */
class PngStripEncoder(
    private val output: OutputStream,
    private val width: Int,
    private val height: Int,
) : StripSink {
    private val deflater = Deflater(Deflater.DEFAULT_COMPRESSION)
    private val compressed = ByteArray(CHUNK_SIZE)
    private val raw = ByteArray(width * BYTES_PER_PIXEL)
    private val row = ByteArray(1 + width * BYTES_PER_PIXEL)
    private var nextRow = 0

    init {
        require(width > 0 && height > 0) { "Image has no pixels: " + width + "x" + height }
        output.write(SIGNATURE)
        val header = ByteArrayOutputStream()
        listOf(width, height).forEach { header.write(it.toBigEndian()) }
        header.write(byteArrayOf(8, COLOR_TYPE_RGBA, 0, 0, 0))
        writeChunk("IHDR", header.toByteArray(), header.size())
    }

    override fun accept(firstRow: Int, rowCount: Int, argb: IntArray) {
        check(firstRow == nextRow) { "Strips out of order: expected row " + nextRow }
        for (y in 0 until rowCount) {
            filterRow(argb, y * width)
            deflater.setInput(row)
            drain()
        }
        nextRow += rowCount
    }

    /** Writes the end of the file. The rows given must be all of the picture. */
    fun finish() {
        check(nextRow == height) { "Picture is incomplete: " + nextRow + " of " + height + " rows" }
        deflater.finish()
        while (!deflater.finished()) writeCompressed()
        deflater.end()
        writeChunk("IEND", ByteArray(0), 0)
        output.flush()
    }

    private fun filterRow(argb: IntArray, offset: Int) {
        for (x in 0 until width) {
            val pixel = argb[offset + x]
            raw[x * BYTES_PER_PIXEL] = (pixel shr 16).toByte()
            raw[x * BYTES_PER_PIXEL + 1] = (pixel shr 8).toByte()
            raw[x * BYTES_PER_PIXEL + 2] = pixel.toByte()
            raw[x * BYTES_PER_PIXEL + 3] = (pixel ushr 24).toByte()
        }
        row[0] = FILTER_SUB
        for (i in raw.indices) {
            val left = if (i < BYTES_PER_PIXEL) 0 else raw[i - BYTES_PER_PIXEL].toInt() and 0xFF
            row[1 + i] = ((raw[i].toInt() and 0xFF) - left).toByte()
        }
    }

    private fun drain() {
        while (!deflater.needsInput()) writeCompressed()
    }

    private fun writeCompressed() {
        val count = deflater.deflate(compressed)
        if (count > 0) writeChunk("IDAT", compressed, count)
    }

    private fun writeChunk(type: String, data: ByteArray, length: Int) {
        val typeBytes = type.toByteArray(Charsets.US_ASCII)
        output.write(length.toBigEndian())
        output.write(typeBytes)
        output.write(data, 0, length)
        val crc = CRC32()
        crc.update(typeBytes)
        crc.update(data, 0, length)
        output.write(crc.value.toInt().toBigEndian())
    }

    private fun Int.toBigEndian() = byteArrayOf((this shr 24).toByte(), (this shr 16).toByte(), (this shr 8).toByte(), toByte())

    private companion object {
        val SIGNATURE = byteArrayOf(0x89.toByte(), 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A)
        const val COLOR_TYPE_RGBA: Byte = 6
        const val FILTER_SUB: Byte = 1
        const val BYTES_PER_PIXEL = 4
        const val CHUNK_SIZE = 64 * 1024
    }
}
