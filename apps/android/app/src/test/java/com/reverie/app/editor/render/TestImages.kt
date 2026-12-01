package com.reverie.app.editor.render

import com.reverie.app.editor.recipe.PhotoEditAdjust
import com.reverie.app.editor.recipe.PhotoEditCrop
import com.reverie.app.editor.recipe.PhotoEditFilter
import com.reverie.app.editor.recipe.PhotoEditRecipe

/** A rendered picture, for asserting on. */
class Picture(val width: Int, val height: Int, val pixels: IntArray) {
    operator fun get(x: Int, y: Int) = pixels[y * width + x]
}

/** A small photo whose every pixel is different, so a wrong turn or flip cannot pass by luck. */
fun knownPhoto(width: Int = 4, height: Int = 3, orientation: ExifOrientation = ExifOrientation.NORMAL): ArrayPixels =
    ArrayPixels(
        width, height,
        IntArray(width * height) { i -> argb(10 + (i % width) * 40, 20 + (i / width) * 60, 30 + i * 7) },
        orientation,
    )

fun solidPhoto(width: Int, height: Int, color: Int) = ArrayPixels(width, height, IntArray(width * height) { color })

fun argb(r: Int, g: Int, b: Int, a: Int = 255) = (a shl 24) or (r shl 16) or (g shl 8) or b

fun red(pixel: Int) = (pixel shr 16) and 0xFF
fun green(pixel: Int) = (pixel shr 8) and 0xFF
fun blue(pixel: Int) = pixel and 0xFF

fun recipe(
    quarterTurns: Int = 0,
    flipH: Boolean = false,
    flipV: Boolean = false,
    straighten: Double = 0.0,
    crop: PhotoEditCrop = PhotoEditCrop.FULL,
    adjust: PhotoEditAdjust = PhotoEditAdjust(),
    filter: PhotoEditFilter? = null,
) = PhotoEditRecipe(
    version = 1,
    crop = crop,
    straightenDeg = straighten,
    quarterTurns = quarterTurns,
    flipH = flipH,
    flipV = flipV,
    adjust = adjust,
    filter = filter,
)

/** Renders at full size and gathers the strips. */
fun render(recipe: PhotoEditRecipe, photo: PixelAccess, outside: Int = PhotoRenderer.OPAQUE_BLACK): Picture {
    val (width, height) = PhotoRenderer.fullSize(recipe, photo)
    return renderAt(recipe, photo, width, height, outside)
}

fun renderAt(recipe: PhotoEditRecipe, photo: PixelAccess, width: Int, height: Int, outside: Int = PhotoRenderer.OPAQUE_BLACK): Picture {
    val pixels = IntArray(width * height)
    val sink = StripSink { firstRow, rowCount, strip -> System.arraycopy(strip, 0, pixels, firstRow * width, rowCount * width) }
    PhotoRenderer.render(recipe, photo, width, height, outside, sink)
    return Picture(width, height, pixels)
}
