package com.reverie.app.editor.encode

import java.io.OutputStream

/** A buffered byte writer without the lock `BufferedOutputStream` takes on every byte. */
internal class ByteSink(private val output: OutputStream) {
    private val buffer = ByteArray(BUFFER_SIZE)
    private var used = 0

    fun write(byte: Int) {
        if (used == buffer.size) drain()
        buffer[used++] = byte.toByte()
    }

    fun write(bytes: ByteArray) = bytes.forEach { write(it.toInt()) }

    fun writeShort(value: Int) {
        write(value shr 8)
        write(value)
    }

    /** A JPEG marker segment: the marker, then the length (which counts its own two bytes), then the [payload]. */
    fun writeSegment(marker: Int, payload: ByteArray) {
        writeShort(marker)
        writeShort(payload.size + 2)
        write(payload)
    }

    fun flush() {
        drain()
        output.flush()
    }

    private fun drain() {
        output.write(buffer, 0, used)
        used = 0
    }

    private companion object {
        const val BUFFER_SIZE = 64 * 1024
    }
}
