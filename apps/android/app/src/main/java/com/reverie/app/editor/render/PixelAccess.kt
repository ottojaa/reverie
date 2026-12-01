package com.reverie.app.editor.render

/** Random access to the pixels the renderer samples. Coordinates are inside `[0, width) x [0, height)`. */
interface PixelAccess {
    val width: Int
    val height: Int
    val hasAlpha: Boolean
    val orientation: ExifOrientation

    /** Straight ARGB. */
    fun argb(x: Int, y: Int): Int
}

/** A photo that is in memory whole: the screen-sized proxy of the live preview and the filter thumbnails. */
class ArrayPixels(
    override val width: Int,
    override val height: Int,
    private val pixels: IntArray,
    override val orientation: ExifOrientation = ExifOrientation.NORMAL,
    override val hasAlpha: Boolean = false,
) : PixelAccess {
    init {
        require(pixels.size == width * height) { "Pixel count does not match the size: " + pixels.size }
    }

    override fun argb(x: Int, y: Int) = pixels[y * width + x]
}
