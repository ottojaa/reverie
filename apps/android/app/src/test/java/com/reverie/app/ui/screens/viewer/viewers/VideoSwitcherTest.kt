package com.reverie.app.ui.screens.viewer.viewers

import com.reverie.app.data.repository.SignedUrls
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import org.junit.Assert.assertEquals
import org.junit.Test

private const val FILE = "https://api.test/files/clip.mp4?e=1&s=a"
private const val HLS = "https://api.test/files/hls/1/a/hash/master.m3u8"
private const val FRESH_FILE = "https://api.test/files/clip.mp4?e=2&s=b"
private const val FRESH_HLS = "https://api.test/files/hls/2/b/hash/master.m3u8"

private data class Load(val url: String, val isStream: Boolean, val positionMs: Long)

private class FakePlayer : SourcePlayer {
    val loads = mutableListOf<Load>()
    override var positionMs = 0L

    override fun load(url: String, isStream: Boolean, positionMs: Long) {
        loads += Load(url, isStream, positionMs)
        this.positionMs = positionMs
    }
}

class VideoSwitcherTest {
    private val player = FakePlayer()
    private var signings = 0
    private var sign: suspend () -> SignedUrls? = { SignedUrls(FRESH_FILE, FRESH_HLS) }
    private var notices = 0
    private val switcher = VideoSwitcher(
        player,
        CoroutineScope(Dispatchers.Unconfined),
        refreshSignedUrls = {
            signings += 1
            sign()
        },
        onOriginalUnplayable = { notices += 1 },
    )

    private fun start(preferOriginal: Boolean, hlsUrl: String? = HLS) =
        switcher.start(SignedUrls(FILE, hlsUrl), preferOriginal, positionMs = 100)

    @Test
    fun `a video opens on the stream unless the original is remembered`() {
        start(preferOriginal = false)
        assertEquals(Load(HLS, isStream = true, 100), player.loads.last())
        assertEquals(QualityChoice.Auto, switcher.choice)

        start(preferOriginal = true)
        assertEquals(Load(FILE, isStream = false, 100), player.loads.last())
        assertEquals(QualityChoice.Original, switcher.choice)
    }

    @Test
    fun `a video without a ladder plays its file and offers no choice, whatever is remembered`() {
        start(preferOriginal = true, hlsUrl = null)

        assertEquals(Load(FILE, isStream = false, 100), player.loads.last())
        assertEquals(VideoSource.ONLY_ORIGINAL, switcher.source)
    }

    @Test
    fun `picking Original and then a rung carries the position across`() {
        start(preferOriginal = false)
        player.positionMs = 31_000

        switcher.choose(QualityChoice.Original)
        assertEquals(Load(FILE, isStream = false, 31_000), player.loads.last())

        player.positionMs = 42_000
        switcher.choose(QualityChoice.Rung(480))
        assertEquals(Load(HLS, isStream = true, 42_000), player.loads.last())
        assertEquals(QualityChoice.Rung(480), switcher.choice)
    }

    @Test
    fun `a change of rung within the stream loads nothing`() {
        start(preferOriginal = false)

        switcher.choose(QualityChoice.Rung(720))
        switcher.choose(QualityChoice.Auto)

        assertEquals(1, player.loads.size)
        assertEquals(QualityChoice.Auto, switcher.choice)
    }

    @Test
    fun `an original that cannot play switches to Auto in place and says so`() {
        start(preferOriginal = true)
        player.positionMs = 9_000

        switcher.onError(isTokenRefusal = false)

        assertEquals(Load(HLS, isStream = true, 9_000), player.loads.last())
        assertEquals(QualityChoice.Auto, switcher.choice)
        assertEquals(1, notices)
        assertEquals(0, signings)
    }

    @Test
    fun `an original with no decoder for its picture switches to Auto`() {
        start(preferOriginal = true)

        switcher.onOriginalUnsupported()

        assertEquals(VideoSource.STREAM, switcher.source)
        assertEquals(1, notices)
    }

    @Test
    fun `a refused signature on the original is signed again and carries on there`() {
        start(preferOriginal = true)
        player.positionMs = 9_000

        switcher.onError(isTokenRefusal = true)

        assertEquals(Load(FRESH_FILE, isStream = false, 9_000), player.loads.last())
        assertEquals(0, notices)

        player.positionMs = 12_000
        switcher.choose(QualityChoice.Auto)
        assertEquals(Load(FRESH_HLS, isStream = true, 12_000), player.loads.last())
    }

    @Test
    fun `an original refused over and over is given up for Auto`() {
        start(preferOriginal = true)

        repeat(MAX_TOKEN_REFRESHES + 1) { switcher.onError(isTokenRefusal = true) }

        assertEquals(MAX_TOKEN_REFRESHES, signings)
        assertEquals(VideoSource.STREAM, switcher.source)
        assertEquals(1, notices)
    }

    @Test
    fun `a frame on screen starts the count of refusals again`() {
        start(preferOriginal = true)

        repeat(MAX_TOKEN_REFRESHES + 1) {
            switcher.onError(isTokenRefusal = true)
            switcher.onFirstFrame()
        }

        assertEquals(VideoSource.ORIGINAL, switcher.source)
    }

    @Test
    fun `a signing that returns after the viewer picked another source is dropped`() {
        val signing = CompletableDeferred<SignedUrls?>()
        sign = { signing.await() }
        start(preferOriginal = true)
        switcher.onError(isTokenRefusal = true)

        switcher.choose(QualityChoice.Auto)
        val loads = player.loads.size
        signing.complete(SignedUrls(FRESH_FILE, FRESH_HLS))

        assertEquals(loads, player.loads.size)
        assertEquals(VideoSource.STREAM, switcher.source)
    }

    @Test
    fun `a stream that fails plays the original with no choice left, and later errors are let be`() {
        start(preferOriginal = false)
        player.positionMs = 5_000

        switcher.onError(isTokenRefusal = false)
        switcher.onError(isTokenRefusal = false)

        assertEquals(Load(FILE, isStream = false, 5_000), player.loads.last())
        assertEquals(2, player.loads.size)
        assertEquals(VideoSource.ONLY_ORIGINAL, switcher.source)
        assertEquals(0, notices)
    }

    @Test
    fun `a signing that fails gives the source up`() {
        sign = { null }
        start(preferOriginal = false)

        switcher.onError(isTokenRefusal = true)

        assertEquals(Load(FILE, isStream = false, 100), player.loads.last())
    }
}
