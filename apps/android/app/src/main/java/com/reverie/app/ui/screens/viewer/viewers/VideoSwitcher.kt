package com.reverie.app.ui.screens.viewer.viewers

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.reverie.app.data.repository.SignedUrls
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

// Signing again and reloading is tried this many times in a row when a URL's signature is refused;
// a successful frame resets the count. Past it the source is given up on instead of looping on a dead URL.
internal const val MAX_TOKEN_REFRESHES = 2

/** What the player is playing. */
internal enum class VideoSource {
    /** The HLS ladder. */
    STREAM,

    /** The original file, picked over the ladder. */
    ORIGINAL,

    /** The original file because there is nothing else: no ladder, or the ladder failed. */
    ONLY_ORIGINAL,
}

/** What switching sources needs of the player. */
internal interface SourcePlayer {
    val positionMs: Long

    /** Loads [url] at [positionMs], keeping the play/pause state. */
    fun load(url: String, isStream: Boolean, positionMs: Long)
}

/**
 * Decides which source the player is on: the viewer's choice between the ladder and the original, and
 * what to do when the one playing fails. A refused signature (403/410) is signed again and reloaded in
 * place. An original that cannot play falls back to the ladder; a ladder that cannot, to the original.
 */
internal class VideoSwitcher(
    private val player: SourcePlayer,
    private val scope: CoroutineScope,
    private val refreshSignedUrls: suspend () -> SignedUrls?,
    private val onOriginalUnplayable: () -> Unit,
) {
    var source by mutableStateOf(VideoSource.ONLY_ORIGINAL)
        private set

    /** The URLs of the latest signing, which outdate the page's own once signed again. */
    var urls by mutableStateOf<SignedUrls?>(null)
        private set

    /** The rung (by shorter side) the viewer pinned; null leaves it to bandwidth. */
    var pinnedHeight by mutableStateOf<Int?>(null)
        private set

    /** The ladder's rungs, best first, as far as they are known. */
    var rungs by mutableStateOf<List<Int>>(emptyList())

    private var refreshes = 0

    // Moves on whenever a source is chosen anew, so a signing that returns late is dropped.
    private var generation = 0

    val choice: QualityChoice
        get() {
            if (source == VideoSource.ORIGINAL) return QualityChoice.Original

            return pinnedHeight?.let(QualityChoice::Rung) ?: QualityChoice.Auto
        }

    /** A video (re)loads: on the original if [preferOriginal] and there is a ladder to pick it over. */
    fun start(signed: SignedUrls, preferOriginal: Boolean, positionMs: Long) {
        stop()
        urls = signed
        play(if (preferOriginal) VideoSource.ORIGINAL else VideoSource.STREAM, positionMs)
    }

    /** The player dropped its media. */
    fun stop() {
        startOver()
        source = VideoSource.ONLY_ORIGINAL
        urls = null
        pinnedHeight = null
        rungs = emptyList()
    }

    /** The viewer picked from the quality menu. A change of rung within the stream loads nothing. */
    fun choose(choice: QualityChoice) {
        pinnedHeight = (choice as? QualityChoice.Rung)?.height
        val target = if (choice == QualityChoice.Original) VideoSource.ORIGINAL else VideoSource.STREAM
        if (target == source) return
        startOver()
        play(target, player.positionMs)
    }

    fun onFirstFrame() {
        refreshes = 0
    }

    fun onError(isTokenRefusal: Boolean) {
        if (source == VideoSource.ONLY_ORIGINAL) return
        val position = player.positionMs
        if (!isTokenRefusal || refreshes >= MAX_TOKEN_REFRESHES) return giveUp(position)
        refreshes += 1
        val asked = generation
        scope.launch {
            val fresh = refreshSignedUrls()
            if (asked != generation) return@launch
            if (fresh == null) return@launch giveUp(position)
            urls = fresh
            play(source, position)
        }
    }

    /** The original loaded, but this device can't decode its picture: it would play as sound only. */
    fun onOriginalUnsupported() {
        if (source == VideoSource.ORIGINAL) giveUp(player.positionMs)
    }

    private fun startOver() {
        generation += 1
        refreshes = 0
    }

    private fun giveUp(positionMs: Long) {
        if (source == VideoSource.STREAM) return play(VideoSource.ONLY_ORIGINAL, positionMs)
        startOver()
        onOriginalUnplayable()
        play(VideoSource.STREAM, positionMs)
    }

    private fun play(target: VideoSource, positionMs: Long) {
        val signed = urls ?: return
        val hlsUrl = signed.hlsUrl
        source = if (hlsUrl == null) VideoSource.ONLY_ORIGINAL else target
        if (source == VideoSource.STREAM && hlsUrl != null) return player.load(hlsUrl, isStream = true, positionMs)
        player.load(signed.fileUrl, isStream = false, positionMs)
    }
}
