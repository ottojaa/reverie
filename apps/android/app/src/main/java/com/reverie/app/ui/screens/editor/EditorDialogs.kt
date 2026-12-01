package com.reverie.app.ui.screens.editor

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.reverie.app.editor.save.SaveMode
import com.reverie.app.editor.save.SaveProgress
import com.reverie.app.ui.components.ConfirmDialog

/** The question or message the editor is waiting on, if any, and the progress of a save under way. */
@Composable
fun EditorDialogs(state: EditorUiState, actions: EditorActions) {
    state.work?.let { WorkDialog(it, actions.onCancelSave) }
    when (val dialog = state.dialog) {
        null -> Unit
        EditorDialog.Discard -> ConfirmDialog(
            title = "Discard your changes?",
            message = "The edits you made to this photo will be lost.",
            confirmLabel = "Discard",
            onConfirm = actions.onDiscard,
            onDismiss = actions.onDialogDismiss,
            dismissLabel = "Keep editing",
            destructive = true,
        )
        EditorDialog.Revert -> ConfirmDialog(
            title = "Revert to the original?",
            message = "The photo goes back to how it was before it was edited, and its edits are removed.",
            confirmLabel = "Revert",
            onConfirm = actions.onConfirmRevert,
            onDismiss = actions.onDialogDismiss,
            destructive = true,
        )
        EditorDialog.Conflict -> AlertDialog(
            onDismissRequest = actions.onDialogDismiss,
            title = { Text("This photo changed elsewhere") },
            text = { Text("It was edited or replaced after you opened it, so nothing was saved. Reload to start again from the current photo.") },
            confirmButton = { TextButton(onClick = actions.onReload) { Text("Reload") } },
            dismissButton = { TextButton(onClick = actions.onDialogDismiss) { Text("Not now") } },
        )
        is EditorDialog.Problem -> AlertDialog(
            onDismissRequest = actions.onDialogDismiss,
            title = { Text("That did not work") },
            text = { Text(dialog.message) },
            confirmButton = { TextButton(onClick = actions.onDialogDismiss) { Text("OK") } },
        )
    }
}

@Composable
private fun WorkDialog(work: WorkStatus, onCancel: () -> Unit) {
    val (title, fraction) = describe(work)
    AlertDialog(
        onDismissRequest = {},
        title = { Text(title) },
        text = {
            Column {
                if (fraction == null) LinearProgressIndicator(Modifier.padding(top = 8.dp))
                else LinearProgressIndicator(progress = { fraction }, modifier = Modifier.padding(top = 8.dp))
            }
        },
        confirmButton = {
            if (work.mode != null) TextButton(onClick = onCancel) { Text("Cancel") }
        },
    )
}

private fun describe(work: WorkStatus): Pair<String, Float?> {
    val what = if (work.mode == SaveMode.COPY) "Saving a copy" else "Saving"
    return when (val progress = work.progress) {
        is SaveProgress.Rendering -> "$what: rendering" to progress.percent / 100f
        is SaveProgress.Uploading -> "$what: uploading" to progress.percent / 100f
        else -> (if (work.mode == null) "Reverting" else what) to null
    }
}
