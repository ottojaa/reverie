package com.reverie.app.ui.screens.viewer.viewers

import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.MimeTypes
import androidx.media3.common.TrackGroup
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.TrackSelectionParameters
import androidx.media3.common.Tracks
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class)
class VideoSettingsTest {
    private val english = audio("en")
    private val finnish = audio("fi")
    private var parameters = TrackSelectionParameters.Builder(
        androidx.test.core.app.ApplicationProvider.getApplicationContext(),
    ).build()

    private fun audio(language: String, support: Int = C.FORMAT_HANDLED, selected: Boolean = false): Tracks.Group {
        val format = Format.Builder().setSampleMimeType(MimeTypes.AUDIO_AAC).setLanguage(language).build()
        return Tracks.Group(TrackGroup(language, format), false, intArrayOf(support), booleanArrayOf(selected))
    }

    private fun audioSetting(vararg groups: Tracks.Group) =
        toAudioSetting(Tracks(groups.toList()), { parameters }, { it.language.orEmpty() }) { parameters = it }

    @Test
    fun `quality lists Auto, the rungs and Original, and names what Auto plays`() {
        var picked: QualityChoice? = null
        val setting = toQualitySetting(listOf(720, 480), QualityChoice.Auto, "720p") { picked = it }

        assertEquals("Auto · 720p", setting.value)
        assertEquals(listOf("Auto", "720p", "480p", "Original"), setting.options.map { it.label })
        assertEquals(listOf(true, false, false, false), setting.options.map { it.isPicked })
        setting.options.last().pick()
        assertEquals(QualityChoice.Original, picked)
    }

    @Test
    fun `speed marks the current one and hands on the picked one`() {
        var picked: Float? = null
        val setting = toSpeedSetting(1.5f) { picked = it }

        assertEquals("1.5x", setting.value)
        assertEquals("1.5x", setting.options.single { it.isPicked }.label)
        setting.options.single { it.label == "Normal" }.pick()
        assertEquals(1f, picked)
    }

    @Test
    fun `one playable audio track is nothing to choose`() {
        assertNull(audioSetting())
        assertNull(audioSetting(english))
        assertNull(audioSetting(english, audio("fi", support = C.FORMAT_UNSUPPORTED_SUBTYPE)))
    }

    @Test
    fun `an audio track is pinned by picking it and handed back by Auto`() {
        val setting = checkNotNull(audioSetting(english, finnish))
        assertEquals("Auto", setting.value)
        assertEquals(listOf("Auto", "en", "fi"), setting.options.map { it.label })

        setting.options.last().pick()
        assertEquals(
            listOf(TrackSelectionOverride(finnish.mediaTrackGroup, 0)),
            parameters.overrides.values.toList(),
        )
        val pinned = checkNotNull(audioSetting(english, audio("fi", selected = true)))
        assertEquals("fi", pinned.value)
        assertEquals("fi", pinned.options.single { it.isPicked }.label)

        pinned.options.first().pick()
        assertTrue(parameters.overrides.isEmpty())
    }

    @Test
    fun `an audio pick keeps a video rung pinned since the menu opened`() {
        val setting = checkNotNull(audioSetting(english, finnish))
        val picture = TrackGroup("v", Format.Builder().setSampleMimeType(MimeTypes.VIDEO_H264).build())
        parameters = parameters.buildUpon().setOverrideForType(TrackSelectionOverride(picture, 0)).build()

        setting.options.last().pick()

        assertEquals(2, parameters.overrides.size)
    }
}
