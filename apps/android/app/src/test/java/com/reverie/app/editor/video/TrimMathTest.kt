package com.reverie.app.editor.video

import com.reverie.app.editor.recipe.VideoTrimRecipe
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TrimMathTest {
    private val duration = 42_000L
    private val whole = TrimMath.full(duration)

    @Test
    fun `the duration is rounded up to the millisecond like the server does`() {
        assertEquals(42_001L, TrimMath.durationMs(42.0005))
        assertEquals(42_000L, TrimMath.durationMs(42.0))
    }

    @Test
    fun `the start cannot pass the end minus the minimum length`() {
        val range = TrimRange(5_000, 20_000)
        assertEquals(TrimRange(19_000, 20_000), TrimMath.moveStart(range, 30_000, duration))
        assertEquals(TrimRange(19_000, 20_000), TrimMath.moveStart(range, 19_500, duration))
    }

    @Test
    fun `the end cannot pass the start plus the minimum length`() {
        val range = TrimRange(5_000, 20_000)
        assertEquals(TrimRange(5_000, 6_000), TrimMath.moveEnd(range, 1_000, duration))
    }

    @Test
    fun `the handles stay inside the video`() {
        val range = TrimRange(5_000, 20_000)
        assertEquals(TrimRange(0, 20_000), TrimMath.moveStart(range, -3_000, duration))
        assertEquals(TrimRange(5_000, duration), TrimMath.moveEnd(range, 99_000, duration))
    }

    @Test
    fun `a video shorter than the minimum can only be kept whole`() {
        val short = 600L
        val range = TrimMath.full(short)
        assertEquals(600L, TrimMath.minLengthMs(short))
        assertEquals(range, TrimMath.moveStart(range, 400, short))
        assertEquals(range, TrimMath.moveEnd(range, 200, short))
    }

    @Test
    fun `a position on the strip maps to a time and back`() {
        assertEquals(21_000L, TrimMath.msAt(0.5f, duration))
        assertEquals(0L, TrimMath.msAt(-1f, duration))
        assertEquals(duration, TrimMath.msAt(2f, duration))
        assertEquals(0.25f, TrimMath.fractionOf(10_500, duration), 0f)
        assertEquals(0f, TrimMath.fractionOf(5, 0), 0f)
    }

    @Test
    fun `the recipe's times are on the original's timeline`() {
        val range = TrimMath.toRange(VideoTrimRecipe.of(1_200, 31_250), duration)
        assertEquals(TrimRange(1_200, 31_250), range)
        assertEquals(VideoTrimRecipe.of(1_200, 31_250), TrimMath.toRecipe(range))
    }

    @Test
    fun `a recipe past the end of the original is held inside it`() {
        assertEquals(TrimRange(40_000, duration), TrimMath.toRange(VideoTrimRecipe.of(40_000, 90_000), duration))
        assertEquals(TrimRange(duration, duration), TrimMath.toRange(VideoTrimRecipe.of(50_000, 90_000), duration))
    }

    @Test
    fun `both handles at the ends is a revert for a trimmed video and nothing for an untouched one`() {
        val opened = TrimRange(1_000, 9_000)
        assertEquals(TrimDecision.Revert, TrimMath.decide(whole, opened, duration, isEdited = true))
        assertEquals(TrimDecision.NoOp, TrimMath.decide(whole, whole, duration, isEdited = false))
    }

    @Test
    fun `a range that is where the video already is changes nothing`() {
        val opened = TrimRange(1_000, 9_000)
        assertEquals(TrimDecision.NoOp, TrimMath.decide(opened, opened, duration, isEdited = true))
    }

    @Test
    fun `any other range is a trim of that range`() {
        val decision = TrimMath.decide(TrimRange(2_000, 9_000), whole, duration, isEdited = false)
        assertEquals(TrimDecision.Trim(VideoTrimRecipe.of(2_000, 9_000)), decision)
    }

    @Test
    fun `only the whole video counts as full`() {
        assertTrue(TrimMath.isFull(whole, duration))
        assertFalse(TrimMath.isFull(TrimRange(1, duration), duration))
        assertFalse(TrimMath.isFull(TrimRange(0, duration - 1), duration))
    }

    @Test
    fun `times read as minutes seconds and tenths`() {
        assertEquals("0:00.0", formatTrimTime(0))
        assertEquals("0:04.2", formatTrimTime(4_299))
        assertEquals("1:05.3", formatTrimTime(65_300))
        assertEquals("12:00.0", formatTrimTime(720_000))
    }

    @Test
    fun `play after dragging the end handle starts the kept part from its start`() {
        val range = TrimRange(10_000, 40_000)

        // The end handle was dragged: the preview sits on the last second, which is inside the kept part.
        assertEquals(10_000L, TrimMath.playFromMs(39_900, range, draggedSincePlay = true))
    }

    @Test
    fun `play after dragging the start handle starts from the start too`() {
        assertEquals(10_000L, TrimMath.playFromMs(10_000, TrimRange(10_000, 40_000), draggedSincePlay = true))
    }

    @Test
    fun `play after a pause with no drag goes on from where it paused`() {
        assertNull(TrimMath.playFromMs(25_000, TrimRange(10_000, 40_000), draggedSincePlay = false))
    }

    @Test
    fun `play with the preview outside the kept part starts from the start`() {
        val range = TrimRange(10_000, 40_000)

        assertEquals(10_000L, TrimMath.playFromMs(0, range, draggedSincePlay = false))
        assertEquals(10_000L, TrimMath.playFromMs(40_000, range, draggedSincePlay = false))
    }
}
