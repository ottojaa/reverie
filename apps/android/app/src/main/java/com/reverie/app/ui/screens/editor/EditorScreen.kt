package com.reverie.app.ui.screens.editor

import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.hilt.navigation.compose.hiltViewModel
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.reverie.app.ui.theme.ReverieTheme
import com.reverie.app.ui.theme.ThemeMode

/** The photo editor of one document. It is always dark, so the photo's colours are judged against a neutral ground. */
@Composable
fun EditorScreen(onClose: () -> Unit, viewModel: EditorViewModel = hiltViewModel()) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val preview by viewModel.preview.collectAsStateWithLifecycle()
    val tiles by viewModel.tiles.collectAsStateWithLifecycle()
    val actions = remember(viewModel) { viewModel.toActions() }

    LaunchedEffect(state.finished) { if (state.finished) onClose() }
    BackHandler { viewModel.requestClose() }

    ReverieTheme(themeMode = ThemeMode.DARK) {
        EditorContent(state, preview, tiles, actions)
    }
}

private fun EditorViewModel.toActions() = EditorActions(
    onCancel = ::requestClose,
    onCompare = ::setComparing,
    onUndo = ::undo,
    onRedo = ::redo,
    onSave = ::save,
    onRevert = { showDialog(EditorDialog.Revert) },
    onTab = ::selectTab,
    onGestureFinished = ::gestureFinished,
    onToggleAutoEnhance = ::toggleAutoEnhance,
    onAdjustItem = ::selectAdjustItem,
    onAdjustValue = ::adjustChanged,
    onAdjustReset = ::adjustReset,
    onFilter = ::selectFilter,
    onFilterStrength = ::filterStrengthChanged,
    onAspect = ::selectAspect,
    onCropDrag = ::cropDragged,
    onStraighten = ::straightenChanged,
    onRotate = ::rotate,
    onFlipHorizontal = ::flipHorizontal,
    onFlipVertical = ::flipVertical,
    onResetCrop = ::resetCrop,
    onRetryLoading = ::retryLoading,
    onDialogDismiss = ::dismissDialog,
    onDiscard = ::discardAndClose,
    onConfirmRevert = ::revertToOriginal,
    onReload = ::reload,
    onCancelSave = ::cancelSave,
)
