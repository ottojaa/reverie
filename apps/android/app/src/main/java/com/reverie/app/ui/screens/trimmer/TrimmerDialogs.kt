package com.reverie.app.ui.screens.trimmer

import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import com.reverie.app.ui.components.ConfirmDialog

/** The question or message the trimmer is waiting on, if any. */
@Composable
fun TrimmerDialogs(state: TrimmerUiState, actions: TrimmerActions) {
    when (val dialog = state.dialog) {
        null -> Unit
        TrimmerDialog.Discard -> ConfirmDialog(
            title = "Discard your changes?",
            message = "The handles go back to where they were when you opened the video.",
            confirmLabel = "Discard",
            onConfirm = actions.onDiscard,
            onDismiss = actions.onDialogDismiss,
            dismissLabel = "Keep trimming",
            destructive = true,
        )
        TrimmerDialog.Revert -> ConfirmDialog(
            title = "Revert to the original?",
            message = "The video goes back to its full length, and its trim is removed.",
            confirmLabel = "Revert",
            onConfirm = actions.onConfirmRevert,
            onDismiss = actions.onDialogDismiss,
            destructive = true,
        )
        TrimmerDialog.Conflict -> AlertDialog(
            onDismissRequest = actions.onDialogDismiss,
            title = { Text("This video changed elsewhere") },
            text = { Text("It was trimmed or replaced after you opened it, so nothing was saved. Reload to start again from the current video.") },
            confirmButton = { TextButton(onClick = actions.onReload) { Text("Reload") } },
            dismissButton = { TextButton(onClick = actions.onDialogDismiss) { Text("Not now") } },
        )
        is TrimmerDialog.Problem -> AlertDialog(
            onDismissRequest = actions.onDialogDismiss,
            title = { Text("That did not work") },
            text = { Text(dialog.message) },
            confirmButton = { TextButton(onClick = actions.onDialogDismiss) { Text("OK") } },
        )
    }
}
