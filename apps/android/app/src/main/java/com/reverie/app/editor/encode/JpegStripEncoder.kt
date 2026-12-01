package com.reverie.app.editor.encode

import com.reverie.app.editor.render.StripSink
import java.io.OutputStream
import kotlin.math.floor

/**
 * A baseline JPEG encoder that takes the picture a band of 16 rows at a time (4:2:0, so 16 rows are one row of
 * blocks) and writes as it goes. The platform's `Bitmap.compress` needs the whole bitmap, which for a 50 MP photo
 * is 200 MB; this holds one band.
 *
 * Rows must arrive in order, 16 at a time except the last band. Pixels with alpha are laid over white.
 */
class JpegStripEncoder(
    output: OutputStream,
    private val width: Int,
    private val height: Int,
    quality: Int = DEFAULT_QUALITY,
) : StripSink {
    private val out = ByteSink(output)
    private val lumaScale = dctScale(JpegTables.luminanceQuant(quality))
    private val chromaScale = dctScale(JpegTables.chrominanceQuant(quality))
    private val paddedWidth = (width + MCU - 1) / MCU * MCU

    private val luma = FloatArray(MCU * paddedWidth)
    private val chromaBlue = FloatArray(MCU * paddedWidth)
    private val chromaRed = FloatArray(MCU * paddedWidth)
    private val subsampledBlue = FloatArray(BLOCK * paddedWidth / 2)
    private val subsampledRed = FloatArray(BLOCK * paddedWidth / 2)
    private val block = FloatArray(64)
    private val coefficients = IntArray(64)

    private var nextRow = 0
    private val previousDc = IntArray(3)
    private var bitBuffer = 0
    private var bitCount = 0

    init {
        require(width > 0 && height > 0) { "Image has no pixels: " + width + "x" + height }
        writeHeaders(quality)
    }

    override fun accept(firstRow: Int, rowCount: Int, argb: IntArray) {
        check(firstRow == nextRow) { "Strips out of order: expected row " + nextRow }
        check(rowCount == MCU || firstRow + rowCount == height) { "Strip is not 16 rows: " + rowCount }
        loadPlanes(rowCount, argb)
        for (mcu in 0 until paddedWidth / MCU) {
            val x = mcu * MCU
            for (i in 0..3) encodeBlock(luma, paddedWidth, x + (i % 2) * BLOCK, (i / 2) * BLOCK, lumaScale, 0, true)
            encodeBlock(subsampledBlue, paddedWidth / 2, x / 2, 0, chromaScale, 1, false)
            encodeBlock(subsampledRed, paddedWidth / 2, x / 2, 0, chromaScale, 2, false)
        }
        nextRow += rowCount
    }

    /** Writes the end of the file. The rows given must be all of the picture. */
    fun finish() {
        check(nextRow == height) { "Picture is incomplete: " + nextRow + " of " + height + " rows" }
        val padding = (8 - bitCount) % 8
        putBits((1 shl padding) - 1, padding)
        out.writeShort(EOI)
        out.flush()
    }

    /** Converts to YCbCr (level shifted by 128), repeating the last row and column to fill whole blocks. */
    private fun loadPlanes(rowCount: Int, argb: IntArray) {
        for (row in 0 until MCU) {
            val source = minOf(row, rowCount - 1) * width
            for (x in 0 until paddedWidth) {
                val pixel = argb[source + minOf(x, width - 1)]
                val alpha = pixel ushr 24
                val r = overWhite((pixel shr 16) and 0xFF, alpha)
                val g = overWhite((pixel shr 8) and 0xFF, alpha)
                val b = overWhite(pixel and 0xFF, alpha)
                val index = row * paddedWidth + x
                luma[index] = 0.299f * r + 0.587f * g + 0.114f * b - 128f
                chromaBlue[index] = -0.168736f * r - 0.331264f * g + 0.5f * b
                chromaRed[index] = 0.5f * r - 0.418688f * g - 0.081312f * b
            }
        }
        for (row in 0 until BLOCK) {
            for (x in 0 until paddedWidth / 2) {
                val top = 2 * row * paddedWidth + 2 * x
                val bottom = top + paddedWidth
                val target = row * (paddedWidth / 2) + x
                subsampledBlue[target] = (chromaBlue[top] + chromaBlue[top + 1] + chromaBlue[bottom] + chromaBlue[bottom + 1]) / 4f
                subsampledRed[target] = (chromaRed[top] + chromaRed[top + 1] + chromaRed[bottom] + chromaRed[bottom + 1]) / 4f
            }
        }
    }

    private fun overWhite(channel: Int, alpha: Int) = if (alpha == 255) channel else (channel * alpha + 255 * (255 - alpha)) / 255

    private fun encodeBlock(plane: FloatArray, stride: Int, left: Int, top: Int, scale: FloatArray, component: Int, isLuma: Boolean) {
        for (y in 0 until BLOCK) System.arraycopy(plane, (top + y) * stride + left, block, y * BLOCK, BLOCK)
        forwardDct(block)
        for (k in 0 until 64) {
            val position = JpegTables.ZIGZAG[k]
            coefficients[k] = floor(block[position] * scale[position] + 0.5f).toInt()
        }
        val dc = if (isLuma) JpegTables.DC_LUMINANCE else JpegTables.DC_CHROMINANCE
        val ac = if (isLuma) JpegTables.AC_LUMINANCE else JpegTables.AC_CHROMINANCE
        val difference = coefficients[0] - previousDc[component]
        previousDc[component] = coefficients[0]
        putSymbolWithValue(dc, bitLength(difference), difference)
        var zeros = 0
        for (k in 1 until 64) {
            val value = coefficients[k]
            if (value == 0) {
                zeros++
                continue
            }
            while (zeros > 15) {
                putSymbolWithValue(ac, ZERO_RUN, 0)
                zeros -= 16
            }
            putSymbolWithValue(ac, (zeros shl 4) or bitLength(value), value)
            zeros = 0
        }
        if (zeros > 0) putSymbolWithValue(ac, END_OF_BLOCK, 0)
    }

    private fun bitLength(value: Int): Int = 32 - Integer.numberOfLeadingZeros(if (value < 0) -value else value)

    /** Writes the code for [symbol], then the [size] low bits of [value] (a negative value as its one's complement). */
    private fun putSymbolWithValue(table: HuffmanTable, symbol: Int, value: Int) {
        val length = table.lengths[symbol]
        check(length > 0) { "No Huffman code for symbol: " + symbol }
        putBits(table.codes[symbol], length)
        val size = symbol and 0x0F
        if (size == 0) return
        putBits(if (value < 0) value - 1 else value, size)
    }

    private fun putBits(value: Int, size: Int) {
        bitBuffer = (bitBuffer shl size) or (value and ((1 shl size) - 1))
        bitCount += size
        while (bitCount >= 8) {
            val byte = (bitBuffer shr (bitCount - 8)) and 0xFF
            out.write(byte)
            if (byte == 0xFF) out.write(0)
            bitCount -= 8
        }
        bitBuffer = bitBuffer and ((1 shl bitCount) - 1)
    }

    private fun writeHeaders(quality: Int) {
        out.writeShort(SOI)
        out.writeSegment(0xFFE0, byteArrayOf(0x4A, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0))
        writeQuantTable(0, JpegTables.luminanceQuant(quality))
        writeQuantTable(1, JpegTables.chrominanceQuant(quality))
        out.writeSegment(
            0xFFC0,
            byteArrayOf(
                8, (height shr 8).toByte(), height.toByte(), (width shr 8).toByte(), width.toByte(), 3,
                1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1,
            ),
        )
        writeHuffmanTable(0x00, JpegTables.DC_LUMINANCE)
        writeHuffmanTable(0x10, JpegTables.AC_LUMINANCE)
        writeHuffmanTable(0x01, JpegTables.DC_CHROMINANCE)
        writeHuffmanTable(0x11, JpegTables.AC_CHROMINANCE)
        out.writeSegment(0xFFDA, byteArrayOf(3, 1, 0x00, 2, 0x11, 3, 0x11, 0, 63, 0))
    }

    private fun writeQuantTable(id: Int, table: IntArray) {
        val bytes = ByteArray(65)
        bytes[0] = id.toByte()
        for (k in 0 until 64) bytes[k + 1] = table[JpegTables.ZIGZAG[k]].toByte()
        out.writeSegment(0xFFDB, bytes)
    }

    private fun writeHuffmanTable(idAndClass: Int, table: HuffmanTable) {
        val bytes = ByteArray(17 + table.values.size)
        bytes[0] = idAndClass.toByte()
        for (i in 0 until 16) bytes[i + 1] = table.bits[i].toByte()
        for (i in table.values.indices) bytes[17 + i] = table.values[i].toByte()
        out.writeSegment(0xFFC4, bytes)
    }

    private companion object {
        const val DEFAULT_QUALITY = 92
        const val MCU = 16
        const val BLOCK = 8
        const val SOI = 0xFFD8
        const val EOI = 0xFFD9
        const val ZERO_RUN = 0xF0
        const val END_OF_BLOCK = 0x00

        /** `1 / (quant * aan(row) * aan(column) * 8)`: the quantiser and the DCT's own scaling folded into one multiply. */
        fun dctScale(quant: IntArray): FloatArray {
            val aan = doubleArrayOf(1.0, 1.387039845, 1.306562965, 1.175875602, 1.0, 0.785694958, 0.541196100, 0.275899379)
            return FloatArray(64) { (1.0 / (quant[it] * aan[it / 8] * aan[it % 8] * 8.0)).toFloat() }
        }
    }
}
