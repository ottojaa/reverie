package com.reverie.app.ui.screens.trimmer

import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.reverie.app.ui.theme.ReverieTheme
import com.reverie.app.ui.theme.ThemeMode

/** The trimmer of one video. It is always dark, like the photo editor. */
@Composable
fun TrimmerScreen(onClose: () -> Unit, viewModel: TrimmerViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val filmstrip by viewModel.filmstrip.collectAsStateWithLifecycle()
    val actions = remember(viewModel) { viewModel.toActions() }

    LaunchedEffect(state.finished) { if (state.finished) onClose() }
    BackHandler { viewModel.requestClose() }

    ReverieTheme(themeMode = ThemeMode.DARK) {
        TrimmerContent(
            state = state,
            filmstrip = filmstrip,
            actions = actions,
            preview = { modifier ->
                val video = state.video
                if (video != null) TrimPreview(video.previewUrl, state.range, state.scrubMs, modifier)
            },
        )
    }
}

private fun TrimmerViewModel.toActions() = TrimmerActions(
    onCancel = ::requestClose,
    onSave = ::save,
    onSaveCopy = ::saveCopy,
    onRevert = { showDialog(TrimmerDialog.Revert) },
    onStartMoved = ::moveStart,
    onEndMoved = ::moveEnd,
    onRetry = ::retryLoading,
    onDialogDismiss = ::dismissDialog,
    onDiscard = ::discardAndClose,
    onConfirmRevert = ::revertToOriginal,
    onReload = ::reload,
)
