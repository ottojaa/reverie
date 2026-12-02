package com.reverie.app.ui.screens.trimmer

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.reverie.app.editor.video.formatTrimTime

/** Said under the filmstrip: the server cuts on whole keyframes, so the start can land a little early. */
const val KEYFRAME_NOTE = "Saving cuts the kept part on the server. The cut starts on the nearest keyframe before the start."

/**
 * The whole trimmer drawn from a state alone. [preview] draws the player (it cannot be drawn by a screenshot test, which
 * passes a still picture instead).
 */
@Composable
fun TrimmerContent(
    state: TrimmerUiState,
    filmstrip: ImageBitmap?,
    actions: TrimmerActions,
    preview: @Composable (Modifier) -> Unit,
    modifier: Modifier = Modifier,
) {
    Surface(modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
            TrimmerHeader(state, actions)
            when (val load = state.load) {
                TrimmerLoad.Loading -> Opening(Modifier.weight(1f))
                is TrimmerLoad.Failed -> CouldNotOpen(load, actions, Modifier.weight(1f))
                TrimmerLoad.Ready -> Trimming(state, filmstrip, actions, preview, Modifier.weight(1f))
            }
        }
    }
    TrimmerDialogs(state, actions)
}

@Composable
private fun Trimming(
    state: TrimmerUiState,
    filmstrip: ImageBitmap?,
    actions: TrimmerActions,
    preview: @Composable (Modifier) -> Unit,
    modifier: Modifier,
) {
    Column(modifier.verticalScroll(rememberScrollState()).padding(bottom = 16.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
        preview(Modifier.fillMaxWidth().aspectRatio(16f / 9f))
        Times(state, Modifier.padding(horizontal = 16.dp))
        TrimFilmstrip(filmstrip, state.durationMs, state.range, actions.onStartMoved, actions.onEndMoved)
        Note(state.video?.trimRunning == true, Modifier.padding(horizontal = 16.dp))
    }
}

/** The start and end on the left, the kept length on the right. */
@Composable
private fun Times(state: TrimmerUiState, modifier: Modifier) {
    val digits = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = TABULAR)
    Row(modifier.fillMaxWidth(), Arrangement.SpaceBetween, Alignment.CenterVertically) {
        Text("${formatTrimTime(state.range.startMs)} – ${formatTrimTime(state.range.endMs)}", style = digits)
        Text(
            "${formatTrimTime(state.range.endMs - state.range.startMs)} of ${formatTrimTime(state.durationMs)}",
            style = digits,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

private const val TABULAR = "tnum"

@Composable
private fun Note(trimRunning: Boolean, modifier: Modifier) {
    val text = if (trimRunning) "A trim of this video is already running. Saving is possible when it has finished." else KEYFRAME_NOTE
    Text(
        text,
        modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(16.dp))
            .background(MaterialTheme.colorScheme.surfaceContainer)
            .padding(16.dp),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

@Composable
private fun Opening(modifier: Modifier) {
    Column(modifier.fillMaxWidth(), Arrangement.Center, Alignment.CenterHorizontally) {
        CircularProgressIndicator()
        Text("Opening the video", Modifier.padding(top = 16.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun CouldNotOpen(load: TrimmerLoad.Failed, actions: TrimmerActions, modifier: Modifier) {
    Column(modifier.fillMaxWidth().padding(32.dp), Arrangement.Center, Alignment.CenterHorizontally) {
        Text(load.message, textAlign = TextAlign.Center)
        Row(Modifier.padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            OutlinedButton(onClick = actions.onCancel) { Text("Close") }
            Button(onClick = actions.onRetry) { Text("Try again") }
        }
    }
}
