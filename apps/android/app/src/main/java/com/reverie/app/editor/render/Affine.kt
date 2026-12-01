package com.reverie.app.editor.render

import kotlin.math.cos
import kotlin.math.sin

/**
 * A 2D affine map `x' = a x + b y + c`, `y' = d x + e y + f`, in continuous coordinates where a pixel `(i, j)`
 * covers `[i, i + 1) x [j, j + 1)` and its centre is `(i + 0.5, j + 0.5)`.
 */
data class Affine(
    val a: Double, val b: Double, val c: Double,
    val d: Double, val e: Double, val f: Double,
) {
    fun mapX(x: Double, y: Double) = a * x + b * y + c
    fun mapY(x: Double, y: Double) = d * x + e * y + f

    /** The map that does `this` first and then [next]. */
    fun then(next: Affine) = Affine(
        a = next.a * a + next.b * d, b = next.a * b + next.b * e, c = next.a * c + next.b * f + next.c,
        d = next.d * a + next.e * d, e = next.d * b + next.e * e, f = next.d * c + next.e * f + next.f,
    )

    fun invert(): Affine {
        val det = a * e - b * d
        check(det != 0.0) { "Affine map has no inverse" }
        val ia = e / det
        val ib = -b / det
        val id = -d / det
        val ie = a / det
        return Affine(ia, ib, -(ia * c + ib * f), id, ie, -(id * c + ie * f))
    }

    companion object {
        val IDENTITY = Affine(1.0, 0.0, 0.0, 0.0, 1.0, 0.0)

        fun translate(dx: Double, dy: Double) = Affine(1.0, 0.0, dx, 0.0, 1.0, dy)

        /** A clockwise turn by [degrees] on a screen (y points down) about ([cx], [cy]). */
        fun rotateClockwise(degrees: Double, cx: Double, cy: Double): Affine {
            val radians = Math.toRadians(degrees)
            val cosine = cos(radians)
            val sine = sin(radians)
            return Affine(
                cosine, -sine, cx - cosine * cx + sine * cy,
                sine, cosine, cy - sine * cx - cosine * cy,
            )
        }
    }
}

/**
 * How a camera file's pixels must be turned to be upright: the EXIF orientation tag. The decoder that reads regions
 * of a file hands out its pixels as stored, so the renderer folds the turn into its geometry instead.
 */
enum class ExifOrientation(val tag: Int, val swapsAxes: Boolean) {
    NORMAL(1, false),
    FLIP_HORIZONTAL(2, false),
    ROTATE_180(3, false),
    FLIP_VERTICAL(4, false),
    TRANSPOSE(5, true),
    ROTATE_90(6, true),
    TRANSVERSE(7, true),
    ROTATE_270(8, true),
    ;

    /** The map from the stored pixels of a [width] x [height] file to the upright picture. */
    fun toUpright(width: Int, height: Int): Affine {
        val w = width.toDouble()
        val h = height.toDouble()
        return when (this) {
            NORMAL -> Affine.IDENTITY
            FLIP_HORIZONTAL -> Affine(-1.0, 0.0, w, 0.0, 1.0, 0.0)
            ROTATE_180 -> Affine(-1.0, 0.0, w, 0.0, -1.0, h)
            FLIP_VERTICAL -> Affine(1.0, 0.0, 0.0, 0.0, -1.0, h)
            TRANSPOSE -> Affine(0.0, 1.0, 0.0, 1.0, 0.0, 0.0)
            ROTATE_90 -> Affine(0.0, -1.0, h, 1.0, 0.0, 0.0)
            TRANSVERSE -> Affine(0.0, -1.0, h, -1.0, 0.0, w)
            ROTATE_270 -> Affine(0.0, 1.0, 0.0, -1.0, 0.0, w)
        }
    }

    companion object {
        /** The orientation for an EXIF tag value; unknown values (and 0) mean upright. */
        fun fromTag(tag: Int): ExifOrientation = entries.firstOrNull { it.tag == tag } ?: NORMAL
    }
}
