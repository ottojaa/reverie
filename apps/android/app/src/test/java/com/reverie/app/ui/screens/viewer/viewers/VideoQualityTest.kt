package com.reverie.app.ui.screens.viewer.viewers

import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.TrackGroup
import androidx.media3.common.Tracks
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class VideoQualityTest {
    @Test
    fun `a rung is named by the picture's shorter side`() {
        assertEquals("1080p", toQualityLabel(1920, 1080))
        assertEquals("1080p", toQualityLabel(1080, 1920))
        assertEquals("480p", toQualityLabel(854, 480))
    }

    @Test
    fun `a rotated signature leaves the set key alone`() {
        val hash = "a".repeat(64)
        val first = "/files/hls/1790000000/AbC-_1/$hash/master.m3u8"
        val rotated = "https://api.example.dev/files/hls/1790003600/ZzY_-9/$hash/master.m3u8"

        assertEquals(toHlsSetKey(first), toHlsSetKey(first.replace("1790000000/AbC-_1", "1790003600/XyZ")))
        assertEquals("/files/hls/$hash/master.m3u8", toHlsSetKey(first))
        assertEquals("https://api.example.dev/files/hls/$hash/master.m3u8", toHlsSetKey(rotated))
    }

    @Test
    fun `only Auto and Original are remembered`() {
        assertEquals(false, toRememberedOriginal(QualityChoice.Auto))
        assertEquals(true, toRememberedOriginal(QualityChoice.Original))
        assertNull(toRememberedOriginal(QualityChoice.Rung(720)))
    }

    @Test
    fun `the button names the choice, and what Auto plays`() {
        assertEquals("Auto", toButtonLabel(QualityChoice.Auto, playingLabel = null))
        assertEquals("Auto · 720p", toButtonLabel(QualityChoice.Auto, "720p"))
        assertEquals("480p", toButtonLabel(QualityChoice.Rung(480), "720p"))
        assertEquals("Original", toButtonLabel(QualityChoice.Original, "720p"))
    }

    @Test
    fun `an original with no picture this device decodes is unsupported, once its tracks are known`() {
        val sound = trackGroup(MimeTypes.AUDIO_AAC, C.FORMAT_HANDLED)
        val picture = trackGroup(MimeTypes.VIDEO_H265, C.FORMAT_HANDLED)
        val tooBig = trackGroup(MimeTypes.VIDEO_H265, C.FORMAT_EXCEEDS_CAPABILITIES)
        val undecodable = trackGroup(MimeTypes.VIDEO_H265, C.FORMAT_UNSUPPORTED_SUBTYPE)

        // Nothing loaded yet.
        assertFalse(isPictureUnsupported(Tracks.EMPTY))
        assertFalse(isPictureUnsupported(Tracks(listOf(picture, sound))))
        // Still tried: a decoder that then fails raises a playback error instead.
        assertFalse(isPictureUnsupported(Tracks(listOf(tooBig, sound))))
        assertTrue(isPictureUnsupported(Tracks(listOf(undecodable, sound))))
        assertTrue(isPictureUnsupported(Tracks(listOf(sound))))
    }

    private fun trackGroup(mimeType: String, support: Int): Tracks.Group {
        val format = Format.Builder().setSampleMimeType(mimeType).build()
        return Tracks.Group(TrackGroup(format), false, intArrayOf(support), booleanArrayOf(true))
    }
}
