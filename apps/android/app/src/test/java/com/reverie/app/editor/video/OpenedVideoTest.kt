package com.reverie.app.editor.video

import com.reverie.app.data.api.model.EditJobDto
import com.reverie.app.data.api.model.VideoEditDto
import com.reverie.app.ui.screens.browse.doc
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

class OpenedVideoTest {
    private val absolute = { url: String -> "https://reverie.test$url" }

    private fun video() = doc("v1", mime = "video/mp4").copy(
        file_hash = "aaaaaaaaaaaaaaaabbbbbbbb",
        duration_seconds = 120.5,
        file_url = "/files/v1.mp4?e=1",
    )

    private fun edit(startMs: Long, endMs: Long, hls: String? = "/files/hls/1/s/orig/master.m3u8") = VideoEditDto(
        recipe = buildJsonObject {
            put("kind", "video_trim")
            put("version", 1)
            put("start_ms", startMs)
            put("end_ms", endMs)
        },
        original_url = "/files/orig.mp4?e=1",
        original_hls_url = hls,
        original_duration_seconds = 300.2,
        original_file_hash = "ccccccccccccccccdddddddd",
        edited_at = "2026-12-02T00:00:00.000Z",
    )

    @Test
    fun `an untrimmed video opens whole and plays the file it shows`() {
        val opened = VideoOpening.open(video(), absolute)
        assertEquals(TrimRange(0, 120_500), opened.range)
        assertEquals(120_500L, opened.durationMs)
        assertFalse(opened.isEdited)
        assertEquals("https://reverie.test/files/v1.mp4?e=1", opened.previewUrl)
        assertFalse(opened.previewIsStream)
        assertEquals("aaaaaaaaaaaaaaaa", opened.filmstripVersion)
        assertEquals("aaaaaaaaaaaaaaaabbbbbbbb", opened.baseFileHash)
    }

    @Test
    fun `an untrimmed video with renditions plays them`() {
        val opened = VideoOpening.open(video().copy(hls_url = "/files/hls/1/s/h/master.m3u8"), absolute)
        assertTrue(opened.previewIsStream)
        assertEquals("https://reverie.test/files/hls/1/s/h/master.m3u8", opened.previewUrl)
    }

    @Test
    fun `a trimmed video reopens with its handles on the originals timeline and plays the original`() {
        val trimmed = video().copy(duration_seconds = 60.0, video_edit = edit(12_000, 72_000))
        val opened = VideoOpening.open(trimmed, absolute)
        assertEquals(TrimRange(12_000, 72_000), opened.range)
        assertEquals("the original's length, not the trimmed one's", 300_200L, opened.durationMs)
        assertTrue(opened.isEdited)
        assertTrue(opened.previewIsStream)
        assertEquals("https://reverie.test/files/hls/1/s/orig/master.m3u8", opened.previewUrl)
        assertEquals("the strip is of the original", "cccccccccccccccc", opened.filmstripVersion)
        assertEquals("the save is against the file shown", "aaaaaaaaaaaaaaaabbbbbbbb", opened.baseFileHash)
    }

    @Test
    fun `an original without renditions plays its file`() {
        val opened = VideoOpening.open(video().copy(video_edit = edit(0, 5_000, hls = null)), absolute)
        assertFalse(opened.previewIsStream)
        assertEquals("https://reverie.test/files/orig.mp4?e=1", opened.previewUrl)
    }

    @Test
    fun `a trim running on the server is reported`() {
        assertFalse(VideoOpening.open(video(), absolute).trimRunning)
        assertTrue(VideoOpening.open(video().copy(edit_job = EditJobDto("job-1")), absolute).trimRunning)
    }

    @Test
    fun `a video of unknown length cannot be opened`() {
        assertRefused(video().copy(duration_seconds = null))
        assertRefused(video().copy(video_edit = edit(0, 5_000).copy(original_duration_seconds = null)))
    }

    @Test
    fun `a video with nothing to play cannot be opened`() {
        assertRefused(video().copy(file_url = null))
    }

    @Test
    fun `a recipe the strict codec refuses cannot be opened`() {
        val bad = edit(0, 5_000).copy(recipe = buildJsonObject { put("version", 1) })
        assertRefused(video().copy(video_edit = bad))
    }

    private fun assertRefused(document: com.reverie.app.data.api.model.DocumentDto) {
        try {
            VideoOpening.open(document, absolute)
            fail("The video should not open")
        } catch (expected: VideoUnavailableException) {
            // Refused with a reason for the person.
        }
    }
}
