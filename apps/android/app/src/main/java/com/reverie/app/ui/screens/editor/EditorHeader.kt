package com.reverie.app.ui.screens.editor

import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.Redo
import androidx.compose.material.icons.automirrored.outlined.Undo
import androidx.compose.material.icons.outlined.Compare
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.reverie.app.editor.save.SaveMode

/** Narrow enough that Cancel, four buttons and Save still fit a 320 dp screen. */
private val BUTTON = 40.dp

/** Cancel, hold-to-compare, undo, redo, the menu and Save, on one row. */
@Composable
fun EditorHeader(state: EditorUiState, actions: EditorActions, modifier: Modifier = Modifier) {
    val ready = state.load == EditorLoad.Ready
    Row(
        modifier = modifier.fillMaxWidth().height(64.dp).padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        TextButton(onClick = actions.onCancel, contentPadding = PaddingValues(horizontal = 8.dp)) { Text("Cancel") }
        Box(Modifier.weight(1f))
        CompareButton(enabled = ready, comparing = state.comparing, onCompare = actions.onCompare)
        IconButton(onClick = actions.onUndo, enabled = ready && state.history.canUndo, modifier = Modifier.size(BUTTON)) {
            Icon(Icons.AutoMirrored.Outlined.Undo, contentDescription = "Undo")
        }
        IconButton(onClick = actions.onRedo, enabled = ready && state.history.canRedo, modifier = Modifier.size(BUTTON)) {
            Icon(Icons.AutoMirrored.Outlined.Redo, contentDescription = "Redo")
        }
        EditorMenu(state, actions, enabled = ready)
        Button(
            onClick = { actions.onSave(SaveMode.REPLACE) },
            enabled = ready && state.isDirty,
            contentPadding = PaddingValues(horizontal = 16.dp),
        ) { Text("Save") }
    }
}

/** Shows the original for as long as it is held down. */
@Composable
private fun CompareButton(enabled: Boolean, comparing: Boolean, onCompare: (Boolean) -> Unit) {
    val tint = if (comparing) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    Box(
        modifier = Modifier
            .size(BUTTON)
            .clip(CircleShape)
            .semantics {
                role = Role.Button
                contentDescription = "Hold to compare with the original"
            }
            .pointerInput(enabled) {
                if (!enabled) return@pointerInput
                awaitEachGesture {
                    awaitFirstDown()
                    onCompare(true)
                    waitForUpOrCancellation()
                    onCompare(false)
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        Icon(Icons.Outlined.Compare, contentDescription = null, tint = tint)
    }
}

@Composable
private fun EditorMenu(state: EditorUiState, actions: EditorActions, enabled: Boolean) {
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }, enabled = enabled, modifier = Modifier.size(BUTTON)) {
            Icon(Icons.Outlined.MoreVert, contentDescription = "More")
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(
                text = { Text("Save copy") },
                enabled = state.isDirty,
                onClick = {
                    open = false
                    actions.onSave(SaveMode.COPY)
                },
            )
            if (state.isEdited) {
                DropdownMenuItem(
                    text = { Text("Revert to original") },
                    onClick = {
                        open = false
                        actions.onRevert()
                    },
                )
            }
        }
    }
}
