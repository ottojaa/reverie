package com.reverie.app.ui.screens.viewer.viewers

import android.net.Uri
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.media3.common.C
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.Tracks
import androidx.media3.datasource.DataSource
import androidx.media3.datasource.HttpDataSource
import androidx.media3.exoplayer.hls.playlist.HlsMultivariantPlaylist
import androidx.media3.exoplayer.hls.playlist.HlsPlaylistParser
import androidx.media3.exoplayer.upstream.ParsingLoadable
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext

/** Auto picks the rung by bandwidth; a rung pins one of the HLS ladder; Original plays the untouched file. */
internal const val AUTO_QUALITY_LABEL = "Auto"
internal const val ORIGINAL_QUALITY_LABEL = "Original"
internal const val ORIGINAL_UNPLAYABLE_NOTICE = "Couldn’t play the original. Switched to Auto."

private const val NOTICE_MS = 5_000L

/** What can be picked from the quality menu. */
internal sealed interface QualityChoice {
    data object Auto : QualityChoice

    /** One rung of the ladder, by the picture's shorter side. */
    data class Rung(val height: Int) : QualityChoice

    data object Original : QualityChoice
}

/** The viewer's choice between Auto and Original, as this device remembers it across videos. */
data class QualityMemory(
    val loadPrefersOriginal: suspend () -> Boolean = { false },
    val savePrefersOriginal: (Boolean) -> Unit = {},
)

/** What picking [choice] leaves to remember: null for a rung, which only holds for the video it was picked on. */
internal fun toRememberedOriginal(choice: QualityChoice): Boolean? =
    when (choice) {
        QualityChoice.Auto -> false
        QualityChoice.Original -> true
        is QualityChoice.Rung -> null
    }

// An HLS token the server refuses answers 403 (tampered) or 410 (expired). The stream's segments
// each carry the token, so playback running past its lifetime (or a paused video resumed later)
// hits this mid-stream; the cure is a freshly signed URL, not the original (signed at the same time).
private val TOKEN_REFUSAL_CODES = setOf(403, 410)

// The per-document path token in an HLS URL: `/files/hls/{exp}/{sig}/{hash}/...`. It changes on every
// signing; the content hash after it does not.
private val HLS_TOKEN = Regex("/files/hls/\\d+/[^/]+/")

/** One rung of the ladder, as the track selection knows it. */
internal data class VideoQualityLevel(
    val label: String,
    val height: Int,
    val groupIndex: Int,
    val trackIndex: Int,
)

/** "1080p" for a 1920x1080 or 1080x1920 rung: named by the picture's shorter side, as the web viewer does. */
internal fun toQualityLabel(width: Int, height: Int): String = "${minOf(width, height)}p"

/** The HLS URL without its signing token, so a rotated signature doesn't look like a different video. */
internal fun toHlsSetKey(hlsUrl: String): String = hlsUrl.substringBefore('?').replace(HLS_TOKEN, "/files/hls/")

internal fun isTokenRefusal(error: PlaybackException): Boolean =
    generateSequence<Throwable>(error) { it.cause }
        .filterIsInstance<HttpDataSource.InvalidResponseCodeException>()
        .any { it.responseCode in TOKEN_REFUSAL_CODES }

private fun Tracks.videoGroup(): Tracks.Group? = groups.firstOrNull { it.type == C.TRACK_TYPE_VIDEO }

/** The playable rungs of the stream, best first. */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
internal fun toQualityLevels(tracks: Tracks): List<VideoQualityLevel> {
    val group = tracks.videoGroup() ?: return emptyList()
    val groupIndex = tracks.groups.indexOf(group)

    return (0 until group.length)
        .filter { group.isTrackSupported(it) }
        .map { index ->
            val format = group.getTrackFormat(index)
            VideoQualityLevel(toQualityLabel(format.width, format.height), minOf(format.width, format.height), groupIndex, index)
        }
        .sortedByDescending { it.height }
}

/** The rung currently being decoded, for the "Auto · 720p" readout. */
internal fun toPlayingLabel(tracks: Tracks): String? {
    val group = tracks.videoGroup() ?: return null
    val index = (0 until group.length).firstOrNull { group.isTrackSelected(it) } ?: return null

    return toQualityLabel(group.getTrackFormat(index).width, group.getTrackFormat(index).height)
}

/** Whether [level] is the rung the player is pinned to. */
internal fun isPinned(player: Player, tracks: Tracks, level: VideoQualityLevel): Boolean {
    val group = tracks.groups.getOrNull(level.groupIndex)?.mediaTrackGroup
    return player.trackSelectionParameters.overrides.values.any {
        it.mediaTrackGroup == group && it.trackIndices.firstOrNull() == level.trackIndex
    }
}

/** Pins [level], or hands the choice back to bandwidth (Auto) for null. */
internal fun selectQuality(player: Player, level: VideoQualityLevel?) {
    player.trackSelectionParameters = player.trackSelectionParameters.buildUpon().apply {
        if (level == null) {
            clearOverridesOfType(C.TRACK_TYPE_VIDEO)
            return@apply
        }
        val group = player.currentTracks.groups[level.groupIndex].mediaTrackGroup
        setOverrideForType(TrackSelectionOverride(group, level.trackIndex))
    }.build()
}

/**
 * The file's tracks are known and none is a picture this device decodes, so it would play as sound
 * only. That covers a video track no decoder takes, and one the extractor left out altogether.
 */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
internal fun isPictureUnsupported(tracks: Tracks): Boolean =
    tracks.groups.isNotEmpty() &&
        !tracks.isTypeSupported(C.TRACK_TYPE_VIDEO, /* allowExceedsCapabilities = */ true)

/** The ladder's rungs as its master playlist names them, for listing them while the original plays. */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
internal suspend fun fetchRungs(sources: DataSource.Factory, hlsUrl: String): List<Int> =
    withContext(Dispatchers.IO) {
        runCatching {
            val source = sources.createDataSource()
            val playlist =
                ParsingLoadable.load(source, HlsPlaylistParser(), Uri.parse(hlsUrl), C.DATA_TYPE_MANIFEST)
            (playlist as? HlsMultivariantPlaylist)?.variants.orEmpty()
                .map { minOf(it.format.width, it.format.height) }
                .filter { it > 0 }
                .distinct()
                .sortedDescending()
        }.getOrDefault(emptyList())
    }

/** The player, as [VideoSwitcher] drives it. */
internal class MediaSourcePlayer(private val player: Player) : SourcePlayer {
    override val positionMs: Long get() = player.currentPosition

    override fun load(url: String, isStream: Boolean, positionMs: Long) {
        val item = MediaItem.Builder().setUri(url)
        if (isStream) item.setMimeType(MimeTypes.APPLICATION_M3U8)
        player.setMediaItem(item.build(), positionMs)
        // A pin names the old source's track group: it is re-applied by height once the tracks arrive.
        selectQuality(player, null)
        player.prepare()
    }
}

/** One short line over the video saying the original was given up on; [onDismiss] after a moment. */
@Composable
internal fun OriginalUnplayableNotice(onDismiss: () -> Unit, modifier: Modifier = Modifier) {
    LaunchedEffect(Unit) {
        delay(NOTICE_MS)
        onDismiss()
    }
    Surface(
        modifier = modifier,
        shape = CircleShape,
        color = Color.Black.copy(alpha = 0.7f),
        contentColor = Color.White,
    ) {
        Text(
            ORIGINAL_UNPLAYABLE_NOTICE,
            style = MaterialTheme.typography.labelMedium,
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
        )
    }
}

/**
 * The quality control over the video: a glass pill with the current choice, opening Auto, one entry
 * per rung and Original. [playingLabel] is the rung Auto currently plays.
 */
@Composable
internal fun QualityMenuButton(
    rungs: List<Int>,
    choice: QualityChoice,
    playingLabel: String?,
    expanded: Boolean,
    onExpandedChange: (Boolean) -> Unit,
    onSelect: (QualityChoice) -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier,
        shape = CircleShape,
        color = Color.Black.copy(alpha = 0.55f),
        contentColor = Color.White,
    ) {
        Row(Modifier.clickable { onExpandedChange(true) }.padding(horizontal = 12.dp, vertical = 6.dp)) {
            Text(toButtonLabel(choice, playingLabel), style = MaterialTheme.typography.labelMedium)
        }
        DropdownMenu(expanded = expanded, onDismissRequest = { onExpandedChange(false) }) {
            QualityItems(rungs, choice, onSelect)
        }
    }
}

internal fun toButtonLabel(choice: QualityChoice, playingLabel: String?): String =
    when (choice) {
        QualityChoice.Auto -> listOfNotNull(AUTO_QUALITY_LABEL, playingLabel).joinToString(" · ")
        is QualityChoice.Rung -> "${choice.height}p"
        QualityChoice.Original -> ORIGINAL_QUALITY_LABEL
    }

/** The menu's entries, in order. */
@Composable
internal fun QualityItems(rungs: List<Int>, choice: QualityChoice, onSelect: (QualityChoice) -> Unit) {
    val choices = listOf(QualityChoice.Auto) + rungs.map(QualityChoice::Rung) + QualityChoice.Original
    choices.forEach { entry ->
        DropdownMenuItem(
            text = { Text(toButtonLabel(entry, playingLabel = null)) },
            leadingIcon = { RadioButton(selected = entry == choice, onClick = null) },
            onClick = { onSelect(entry) },
        )
    }
}
