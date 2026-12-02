package com.reverie.app.ui.screens.trimmer

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.MoreVert
import androidx.compose.material3.Button
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

/** Cancel on the left; the menu and Save on the right. Same sizes as the photo editor's header. */
@Composable
fun TrimmerHeader(state: TrimmerUiState, actions: TrimmerActions, modifier: Modifier = Modifier) {
    Row(
        modifier = modifier.fillMaxWidth().height(64.dp).padding(horizontal = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        TextButton(onClick = actions.onCancel, contentPadding = PaddingValues(horizontal = 8.dp)) { Text("Cancel") }
        Box(Modifier.weight(1f))
        TrimmerMenu(state, actions)
        Button(
            onClick = actions.onSave,
            enabled = state.canSave,
            contentPadding = PaddingValues(horizontal = 16.dp),
        ) { Text(if (state.saving) "Saving…" else "Save") }
    }
}

@Composable
private fun TrimmerMenu(state: TrimmerUiState, actions: TrimmerActions) {
    var open by remember { mutableStateOf(false) }
    val hasItems = state.canSaveCopy || state.canRevert
    Box {
        IconButton(onClick = { open = true }, enabled = hasItems, modifier = Modifier.size(40.dp)) {
            Icon(Icons.Outlined.MoreVert, contentDescription = "More")
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(
                text = { Text("Save copy") },
                enabled = state.canSaveCopy,
                onClick = {
                    open = false
                    actions.onSaveCopy()
                },
            )
            if (state.isEdited) {
                DropdownMenuItem(
                    text = { Text("Revert to original") },
                    enabled = state.canRevert,
                    onClick = {
                        open = false
                        actions.onRevert()
                    },
                )
            }
        }
    }
}
