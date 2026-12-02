package com.reverie.app.editor.video

import com.reverie.app.editor.recipe.VideoTrimRecipe
import kotlin.math.ceil
import kotlin.math.roundToLong

/** The kept part of a video in milliseconds, on the timeline of the ORIGINAL (the file the recipe is made against). */
data class TrimRange(val startMs: Long, val endMs: Long) {
    val lengthMs: Long get() = endMs - startMs
}

/** What Save does with a range. */
sealed interface TrimDecision {
    /** Nothing to send: the range is what the video already is. */
    data object NoOp : TrimDecision

    /** The whole video is kept again, so the original comes back. */
    data object Revert : TrimDecision

    data class Trim(val recipe: VideoTrimRecipe) : TrimDecision
}

/** The rules of the two handles, with no Android in them. */
object TrimMath {
    /** The shortest cut the trimmer allows. */
    const val MIN_LENGTH_MS = 1_000L

    /** The server checks a recipe's end against the duration rounded up to a whole millisecond. */
    fun durationMs(seconds: Double): Long = ceil(seconds * 1000).toLong()

    /**
     * Where Play must seek first, or null to play on from where the preview is. The kept part plays from its start
     * whenever a handle was dragged since the last Play (the preview then sits on the dragged moment, which after
     * the end handle is its last second) or the preview is outside the kept part.
     */
    fun playFromMs(positionMs: Long, range: TrimRange, draggedSincePlay: Boolean): Long? =
        if (draggedSincePlay || positionMs !in range.startMs until range.endMs) range.startMs else null

    /** The shortest range for a video of [durationMs]: a video shorter than the minimum can only be kept whole. */
    fun minLengthMs(durationMs: Long): Long = minOf(MIN_LENGTH_MS, durationMs)

    fun full(durationMs: Long) = TrimRange(0, durationMs)

    fun isFull(range: TrimRange, durationMs: Long): Boolean = range.startMs <= 0 && range.endMs >= durationMs

    /** [range] with its start dragged to [proposedMs]: not before the beginning, not within the minimum of the end. */
    fun moveStart(range: TrimRange, proposedMs: Long, durationMs: Long): TrimRange {
        val latest = (range.endMs - minLengthMs(durationMs)).coerceAtLeast(0)
        return range.copy(startMs = proposedMs.coerceIn(0, latest))
    }

    /** [range] with its end dragged to [proposedMs]: not after the end, not within the minimum of the start. */
    fun moveEnd(range: TrimRange, proposedMs: Long, durationMs: Long): TrimRange {
        val earliest = (range.startMs + minLengthMs(durationMs)).coerceAtMost(durationMs)
        return range.copy(endMs = proposedMs.coerceIn(earliest, durationMs))
    }

    /** The time at [fraction] (0..1) of the strip. */
    fun msAt(fraction: Float, durationMs: Long): Long = (fraction.coerceIn(0f, 1f).toDouble() * durationMs).roundToLong()

    /** Where [ms] sits on the strip, 0..1. */
    fun fractionOf(ms: Long, durationMs: Long): Float {
        if (durationMs <= 0) return 0f
        return (ms.toDouble() / durationMs).coerceIn(0.0, 1.0).toFloat()
    }

    /** The range a stored recipe keeps. The recipe's times are on the original's timeline, so no offset is applied. */
    fun toRange(recipe: VideoTrimRecipe, durationMs: Long): TrimRange {
        val start = recipe.startMs.coerceIn(0, durationMs)
        return TrimRange(start, recipe.endMs.coerceIn(start, durationMs))
    }

    fun toRecipe(range: TrimRange): VideoTrimRecipe = VideoTrimRecipe.of(range.startMs, range.endMs)

    /**
     * What Save does: [opened] is the range the trimmer opened with (the whole video when it was not trimmed), and
     * [isEdited] says whether the video is trimmed now. Both handles at the ends is a revert for a trimmed video
     * and nothing for one that was never trimmed.
     */
    fun decide(range: TrimRange, opened: TrimRange, durationMs: Long, isEdited: Boolean): TrimDecision = when {
        isFull(range, durationMs) -> if (isEdited) TrimDecision.Revert else TrimDecision.NoOp
        range == opened -> TrimDecision.NoOp
        else -> TrimDecision.Trim(toRecipe(range))
    }
}

/** `m:ss.s`, e.g. 1:05.3 (tenths are cut, not rounded, so a handle never shows a time past where it is). */
fun formatTrimTime(ms: Long): String {
    val tenths = ms.coerceAtLeast(0) / 100
    val minutes = tenths / 600
    val seconds = (tenths % 600) / 10
    return "%d:%02d.%d".format(minutes, seconds, tenths % 10)
}
