package com.reverie.app.ui.screens.editor

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Crop
import androidx.compose.material.icons.outlined.PhotoFilter
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

/** The whole editor drawn from a state alone: header, picture, the tool of the selected tab, the tab bar. */
@Composable
fun EditorContent(
    state: EditorUiState,
    preview: PreviewFrame?,
    tiles: List<FilterTile>,
    actions: EditorActions,
    modifier: Modifier = Modifier,
) {
    Surface(modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
            EditorHeader(state, actions)
            when (val load = state.load) {
                is EditorLoad.Loading -> Opening(load, Modifier.weight(1f))
                is EditorLoad.Failed -> CouldNotOpen(load, actions, Modifier.weight(1f))
                EditorLoad.Ready -> Editing(state, preview, tiles, actions, Modifier.weight(1f))
            }
        }
    }
    EditorDialogs(state, actions)
}

@Composable
private fun Editing(
    state: EditorUiState,
    preview: PreviewFrame?,
    tiles: List<FilterTile>,
    actions: EditorActions,
    modifier: Modifier,
) {
    Column(modifier) {
        EditorPicture(
            preview = preview,
            crop = state.recipe.crop,
            showCrop = state.tab == EditorTab.CROP && !state.comparing,
            onCropDrag = actions.onCropDrag,
            onGestureFinished = actions.onGestureFinished,
            modifier = Modifier.weight(1f),
        )
        Box(Modifier.fillMaxWidth().padding(bottom = 8.dp)) {
            when (state.tab) {
                EditorTab.SUGGESTIONS -> SuggestionsTool(state, actions)
                EditorTab.CROP -> CropTool(state, actions)
                EditorTab.ADJUST -> AdjustTool(state, actions)
                EditorTab.FILTERS -> FiltersTool(state, tiles, actions)
            }
        }
        TabBar(state.tab, actions.onTab)
    }
}

@Composable
private fun TabBar(selected: EditorTab, onSelect: (EditorTab) -> Unit) {
    NavigationBar(containerColor = MaterialTheme.colorScheme.surfaceContainer) {
        EditorTab.entries.forEach { tab ->
            NavigationBarItem(
                selected = tab == selected,
                onClick = { onSelect(tab) },
                icon = { Icon(tab.icon(), contentDescription = null) },
                label = { Text(tab.label, maxLines = 1, softWrap = false, style = MaterialTheme.typography.labelSmall.copy(letterSpacing = 0.sp)) },
            )
        }
    }
}

private fun EditorTab.icon(): ImageVector = when (this) {
    EditorTab.SUGGESTIONS -> Icons.Outlined.AutoAwesome
    EditorTab.CROP -> Icons.Outlined.Crop
    EditorTab.ADJUST -> Icons.Outlined.Tune
    EditorTab.FILTERS -> Icons.Outlined.PhotoFilter
}

@Composable
private fun Opening(load: EditorLoad.Loading, modifier: Modifier) {
    Column(modifier.fillMaxWidth(), Arrangement.Center, Alignment.CenterHorizontally) {
        val fraction = load.fraction
        if (fraction == null) CircularProgressIndicator() else CircularProgressIndicator(progress = { fraction })
        Text("Opening the photo", Modifier.padding(top = 16.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun CouldNotOpen(load: EditorLoad.Failed, actions: EditorActions, modifier: Modifier) {
    Column(modifier.fillMaxWidth().padding(32.dp), Arrangement.Center, Alignment.CenterHorizontally) {
        Text(load.message, textAlign = TextAlign.Center)
        Row(Modifier.padding(top = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            OutlinedButton(onClick = actions.onCancel) { Text("Close") }
            Button(onClick = actions.onRetryLoading) { Text("Try again") }
        }
    }
}
