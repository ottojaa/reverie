package com.reverie.app.editor.crop

import com.reverie.app.editor.recipe.PhotoEditCrop
import kotlin.math.max
import kotlin.math.min

/** The eight places a crop rectangle is dragged by. */
enum class CropHandle(val left: Boolean, val right: Boolean, val top: Boolean, val bottom: Boolean) {
    TOP_LEFT(true, false, true, false),
    TOP(false, false, true, false),
    TOP_RIGHT(false, true, true, false),
    RIGHT(false, true, false, false),
    BOTTOM_RIGHT(false, true, false, true),
    BOTTOM(false, false, false, true),
    BOTTOM_LEFT(true, false, false, true),
    LEFT(true, false, false, false),
}

/**
 * Dragging, resizing and fitting a crop. Everything is in fractions of the frame (see [CropBounds]); an aspect lock
 * is a pixel aspect (width over height), or null for a free crop. Each move that would leave the photo is cut short
 * where it meets the edge, so a drag slides along the border instead of freezing.
 */
object CropMath {
    /** The smallest crop side, as a fraction of the frame. */
    const val MIN_SIDE = 0.05

    fun move(bounds: CropBounds, crop: PhotoEditCrop, dx: Double, dy: Double): PhotoEditCrop {
        val target = crop.copy(
            x = (crop.x + dx).coerceIn(0.0, 1.0 - crop.width),
            y = (crop.y + dy).coerceIn(0.0, 1.0 - crop.height),
        )
        return towards(bounds, crop, target)
    }

    fun resize(bounds: CropBounds, crop: PhotoEditCrop, handle: CropHandle, dx: Double, dy: Double, lock: Double?): PhotoEditCrop {
        val free = dragEdges(crop, handle, dx, dy)
        val target = if (lock == null) free else lockAspect(free, crop, handle, lock / bounds.frameAspect)
        return towards(bounds, crop, target)
    }

    private fun dragEdges(crop: PhotoEditCrop, handle: CropHandle, dx: Double, dy: Double): PhotoEditCrop {
        var left = crop.x
        var right = crop.x + crop.width
        var top = crop.y
        var bottom = crop.y + crop.height
        if (handle.left) left = left + dx
        if (handle.right) right = right + dx
        if (handle.top) top = top + dy
        if (handle.bottom) bottom = bottom + dy
        left = left.coerceIn(0.0, crop.x + crop.width - MIN_SIDE)
        right = right.coerceIn(crop.x + MIN_SIDE, 1.0)
        top = top.coerceIn(0.0, crop.y + crop.height - MIN_SIDE)
        bottom = bottom.coerceIn(crop.y + MIN_SIDE, 1.0)
        return PhotoEditCrop(left, top, right - left, bottom - top)
    }

    /**
     * Makes [dragged] keep the fraction ratio [ratio] (width over height). The side the handle moved leads, and the
     * other follows: from the opposite corner for a corner handle, and about the middle for an edge handle.
     */
    private fun lockAspect(dragged: PhotoEditCrop, from: PhotoEditCrop, handle: CropHandle, ratio: Double): PhotoEditCrop {
        val horizontal = handle.left || handle.right
        val vertical = handle.top || handle.bottom
        val leadsWithWidth = horizontal && (!vertical || dragged.width / from.width >= dragged.height / from.height)
        var width = if (leadsWithWidth) dragged.width else dragged.height * ratio
        var height = if (leadsWithWidth) dragged.width / ratio else dragged.height
        if (width > 1.0) { height *= 1.0 / width; width = 1.0 }
        if (height > 1.0) { width *= 1.0 / height; height = 1.0 }
        val x = anchor(handle.left, handle.right, from.x, from.x + from.width, width)
        val y = anchor(handle.top, handle.bottom, from.y, from.y + from.height, height)
        return PhotoEditCrop(x.coerceIn(0.0, 1.0 - width), y.coerceIn(0.0, 1.0 - height), width, height)
    }

    /** The new start of a side of [size]: pinned at the far edge when its near edge moved, centred when neither did. */
    private fun anchor(nearMoved: Boolean, farMoved: Boolean, start: Double, end: Double, size: Double): Double = when {
        nearMoved -> end - size
        farMoved -> start
        else -> (start + end) / 2 - size / 2
    }

    /** The point on the way from [from] to [to] (both crops) that is furthest along and still inside the photo. */
    private fun towards(bounds: CropBounds, from: PhotoEditCrop, to: PhotoEditCrop): PhotoEditCrop {
        if (bounds.contains(to)) return to
        var low = 0.0
        var high = 1.0
        repeat(SEARCH_STEPS) {
            val middle = (low + high) / 2
            if (bounds.contains(lerp(from, to, middle))) low = middle else high = middle
        }
        return lerp(from, to, low)
    }

    private fun lerp(a: PhotoEditCrop, b: PhotoEditCrop, t: Double) = PhotoEditCrop(
        a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.width + (b.width - a.width) * t, a.height + (b.height - a.height) * t,
    )

    /**
     * The largest crop of pixel aspect [aspect] that fits, centred on [crop]'s middle. A null [aspect] keeps the
     * crop's own shape.
     */
    fun fitAspect(bounds: CropBounds, crop: PhotoEditCrop, aspect: Double?): PhotoEditCrop {
        val ratio = (aspect ?: bounds.pixelAspect(crop)) / bounds.frameAspect
        val width = min(1.0, ratio)
        val shape = PhotoEditCrop(0.0, 0.0, width, width / ratio)
        return fitInside(bounds, shape, centreX = crop.x + crop.width / 2, centreY = crop.y + crop.height / 2)
    }

    /**
     * [shape] (its size, not its place) put at the given centre, then shrunk about that centre until it lies in the
     * photo. A centre outside the photo is first drawn towards the middle of the frame.
     */
    fun fitInside(bounds: CropBounds, shape: PhotoEditCrop, centreX: Double, centreY: Double): PhotoEditCrop {
        val (cx, cy) = insideCentre(bounds, centreX, centreY)
        fun at(scale: Double): PhotoEditCrop {
            val w = shape.width * scale
            val h = shape.height * scale
            return PhotoEditCrop((cx - w / 2).coerceIn(0.0, 1.0 - w), (cy - h / 2).coerceIn(0.0, 1.0 - h), w, h)
        }
        if (bounds.contains(at(1.0))) return at(1.0)
        var low = 0.0
        var high = 1.0
        repeat(SEARCH_STEPS) {
            val middle = (low + high) / 2
            if (bounds.contains(at(middle))) low = middle else high = middle
        }
        return at(max(low, MIN_SIDE / max(shape.width, shape.height)).coerceAtMost(1.0))
    }

    private fun insideCentre(bounds: CropBounds, x: Double, y: Double): Pair<Double, Double> {
        val point = PhotoEditCrop(x.coerceIn(0.0, 1.0), y.coerceIn(0.0, 1.0), 0.0, 0.0)
        if (bounds.contains(point)) return point.x to point.y
        var low = 0.0
        var high = 1.0
        repeat(SEARCH_STEPS) {
            val middle = (low + high) / 2
            val candidate = PhotoEditCrop(point.x + (0.5 - point.x) * middle, point.y + (0.5 - point.y) * middle, 0.0, 0.0)
            if (bounds.contains(candidate)) high = middle else low = middle
        }
        return point.x + (0.5 - point.x) * high to point.y + (0.5 - point.y) * high
    }

    private const val SEARCH_STEPS = 24
}
