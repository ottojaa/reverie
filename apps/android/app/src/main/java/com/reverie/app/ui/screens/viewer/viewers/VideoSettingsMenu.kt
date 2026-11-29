package com.reverie.app.ui.screens.viewer.viewers

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.RadioButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.media3.common.C
import androidx.media3.common.Format
import androidx.media3.common.Player
import androidx.media3.common.TrackSelectionOverride
import androidx.media3.common.TrackSelectionParameters
import androidx.media3.common.Tracks
import androidx.media3.ui.DefaultTrackNameProvider
import kotlin.math.abs

private const val QUALITY_TITLE = "Quality"
private const val SPEED_TITLE = "Playback speed"
private const val AUDIO_TITLE = "Audio track"

// The speeds Media3's own settings popup offers, named as it names them.
private val PLAYBACK_SPEEDS = mapOf(
    0.25f to "0.25x",
    0.5f to "0.5x",
    0.75f to "0.75x",
    1f to "Normal",
    1.25f to "1.25x",
    1.5f to "1.5x",
    2f to "2x",
)

/** One setting in the menu: its [title], the [value] it has now, and what can be picked for it. */
internal data class VideoSetting(val title: String, val value: String, val options: List<SettingOption>)

internal data class SettingOption(val label: String, val isPicked: Boolean, val pick: () -> Unit)

/** Auto, one entry per rung and Original. [playingLabel] is the rung Auto currently plays. */
internal fun toQualitySetting(
    rungs: List<Int>,
    choice: QualityChoice,
    playingLabel: String?,
    onSelect: (QualityChoice) -> Unit,
): VideoSetting {
    val choices = listOf(QualityChoice.Auto) + rungs.map(QualityChoice::Rung) + QualityChoice.Original
    val options = choices.map { entry ->
        SettingOption(toChoiceLabel(entry, playingLabel = null), entry == choice) { onSelect(entry) }
    }
    return VideoSetting(QUALITY_TITLE, toChoiceLabel(choice, playingLabel), options)
}

internal fun toSpeedSetting(speed: Float, onSelect: (Float) -> Unit): VideoSetting {
    val current = PLAYBACK_SPEEDS.keys.minBy { abs(it - speed) }
    val options = PLAYBACK_SPEEDS.map { (value, label) ->
        SettingOption(label, value == current) { onSelect(value) }
    }
    return VideoSetting(SPEED_TITLE, PLAYBACK_SPEEDS.getValue(current), options)
}

/**
 * Auto and each audio track this device can play, or null when there is no more than one to choose
 * between. [parameters] is read at the time of a pick, so the pick keeps what was set since.
 */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
internal fun toAudioSetting(
    tracks: Tracks,
    parameters: () -> TrackSelectionParameters,
    toName: (Format) -> String,
    onSelect: (TrackSelectionParameters) -> Unit,
): VideoSetting? {
    val audio = tracks.groups.filter { it.type == C.TRACK_TYPE_AUDIO }.flatMap { group ->
        (0 until group.length)
            .filter { group.isTrackSupported(it) }
            .filter { group.getTrackFormat(it).selectionFlags and C.SELECTION_FLAG_FORCED == 0 }
            .map { group to it }
    }
    if (audio.size < 2) return null
    fun select(change: TrackSelectionParameters.Builder.() -> Unit) {
        val builder = parameters().buildUpon().setTrackTypeDisabled(C.TRACK_TYPE_AUDIO, false)
        onSelect(builder.apply(change).build())
    }
    val overrides = parameters().overrides
    val isAuto = audio.none { (group, _) -> group.mediaTrackGroup in overrides }
    val auto = SettingOption(AUTO_QUALITY_LABEL, isAuto) {
        select { clearOverridesOfType(C.TRACK_TYPE_AUDIO) }
    }
    val named = audio.map { (group, index) ->
        val isPicked = group.mediaTrackGroup in overrides && group.isTrackSelected(index)
        SettingOption(toName(group.getTrackFormat(index)), isPicked) {
            select { setOverrideForType(TrackSelectionOverride(group.mediaTrackGroup, index)) }
        }
    }
    val options = listOf(auto) + named
    return VideoSetting(AUDIO_TITLE, options.firstOrNull { it.isPicked }?.label.orEmpty(), options)
}

/**
 * [VideoSettingsMenu] with what [player] can change: [quality] when the video has a choice of it, the
 * speed, and the audio track when there are several. It opens against [modifier]'s place.
 */
@androidx.annotation.OptIn(androidx.media3.common.util.UnstableApi::class)
@Composable
internal fun PlayerSettingsMenu(
    player: Player,
    quality: VideoSetting?,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val resources = LocalContext.current.resources
    val trackNames = remember(resources) { DefaultTrackNameProvider(resources) }
    val speed = toSpeedSetting(player.playbackParameters.speed, player::setPlaybackSpeed)
    val audio = toAudioSetting(
        player.currentTracks,
        parameters = { player.trackSelectionParameters },
        toName = trackNames::getTrackName,
        onSelect = { player.trackSelectionParameters = it },
    )
    Box(modifier) { VideoSettingsMenu(listOfNotNull(quality, speed, audio), onDismiss) }
}

/**
 * The menu behind the player's settings cog: the settings first, then the options of the one tapped.
 * A pick closes it.
 */
@Composable
internal fun VideoSettingsMenu(settings: List<VideoSetting>, onDismiss: () -> Unit) {
    var openTitle by remember { mutableStateOf<String?>(null) }
    val open = settings.firstOrNull { it.title == openTitle }
    DropdownMenu(expanded = true, onDismissRequest = onDismiss) {
        if (open == null) {
            SettingItems(settings, onOpen = { openTitle = it.title })
        } else {
            OptionItems(open.options, onPick = { onDismiss(); it.pick() })
        }
    }
}

@Composable
internal fun SettingItems(settings: List<VideoSetting>, onOpen: (VideoSetting) -> Unit) {
    settings.forEach { setting ->
        DropdownMenuItem(
            text = {
                Column(Modifier.padding(vertical = 4.dp)) {
                    Text(setting.title)
                    Text(
                        setting.value,
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            },
            onClick = { onOpen(setting) },
        )
    }
}

@Composable
internal fun OptionItems(options: List<SettingOption>, onPick: (SettingOption) -> Unit) {
    options.forEach { option ->
        DropdownMenuItem(
            text = { Text(option.label) },
            leadingIcon = { RadioButton(selected = option.isPicked, onClick = null) },
            onClick = { onPick(option) },
        )
    }
}
