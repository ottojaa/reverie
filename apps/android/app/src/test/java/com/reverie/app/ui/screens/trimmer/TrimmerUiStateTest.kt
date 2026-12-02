package com.reverie.app.ui.screens.trimmer

import com.reverie.app.editor.video.OpenedVideo
import com.reverie.app.editor.video.TrimDecision
import com.reverie.app.editor.video.TrimRange
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class TrimmerUiStateTest {
    private fun video(edited: Boolean, range: TrimRange = TrimRange(0, 60_000), running: Boolean = false) = OpenedVideo(
        baseFileHash = "h", durationMs = 60_000, range = range, isEdited = edited, previewUrl = "u", previewIsStream = false,
        filmstripVersion = "v", trimRunning = running,
    )

    private fun state(video: OpenedVideo, range: TrimRange = video.range, saving: Boolean = false) =
        TrimmerUiState(load = TrimmerLoad.Ready, video = video, range = range, saving = saving)

    @Test
    fun `an untouched video has nothing to save and nothing to leave behind`() {
        val s = state(video(edited = false))
        assertFalse(s.canSave)
        assertFalse(s.isDirty)
        assertFalse(s.canSaveCopy)
        assertFalse(s.canRevert)
        assertEquals(TrimDecision.NoOp, s.decision)
    }

    @Test
    fun `moving a handle makes the state saveable and dirty`() {
        val s = state(video(edited = false), TrimRange(5_000, 60_000))
        assertTrue(s.canSave)
        assertTrue(s.isDirty)
        assertTrue(s.canSaveCopy)
        assertTrue(s.decision is TrimDecision.Trim)
    }

    @Test
    fun `an edited video reopened where it was has nothing new to save but can be reverted`() {
        val s = state(video(edited = true, range = TrimRange(10_000, 20_000)))
        assertFalse(s.canSave)
        assertFalse(s.isDirty)
        assertTrue(s.canRevert)
    }

    @Test
    fun `both handles at the ends of an edited video save as a revert`() {
        val s = state(video(edited = true, range = TrimRange(10_000, 20_000)), TrimRange(0, 60_000))
        assertTrue(s.canSave)
        assertEquals(TrimDecision.Revert, s.decision)
        assertFalse("the whole video is not a trim to copy", s.canSaveCopy)
    }

    @Test
    fun `nothing can be saved while a request is on its way or a trim runs on the server`() {
        val moved = TrimRange(5_000, 60_000)
        assertFalse(state(video(edited = false), moved, saving = true).canSave)
        assertFalse(state(video(edited = false), moved, saving = true).canSaveCopy)
        assertFalse(state(video(edited = false, running = true), moved).canSave)
        assertFalse(state(video(edited = true, running = true), moved).canSaveCopy)
    }

    @Test
    fun `nothing can be done before the video has opened`() {
        val s = TrimmerUiState()
        assertFalse(s.canSave)
        assertFalse(s.canSaveCopy)
        assertFalse(s.canRevert)
        assertFalse(s.isDirty)
    }
}
