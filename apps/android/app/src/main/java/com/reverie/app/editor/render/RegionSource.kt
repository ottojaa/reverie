package com.reverie.app.editor.render

/**
 * A photo the spool reads a band of rows at a time, so a huge file never has to be in memory whole.
 * Pixels are straight (not premultiplied) ARGB ints, and as stored: [orientation] says how to turn them upright.
 */
interface RegionSource {
    val width: Int
    val height: Int
    val orientation: ExifOrientation get() = ExifOrientation.NORMAL

    /** False for a source whose pixels are all opaque. */
    val hasAlpha: Boolean get() = false

    /** The pixels of `[left, right) x [top, bottom)`, row by row. The rectangle lies inside the source. */
    fun decode(left: Int, top: Int, right: Int, bottom: Int): IntArray
}

/** Receives the rendering a band of rows at a time, top to bottom. [argb] is reused: copy what you keep. */
fun interface StripSink {
    fun accept(firstRow: Int, rowCount: Int, argb: IntArray)
}
