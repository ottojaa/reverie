package com.reverie.app.ui.screens.editor

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp

private val CardShape = RoundedCornerShape(12.dp)

/** One card: the editor picks the light and colour sliders from the photo's own histogram. */
@Composable
fun SuggestionsTool(state: EditorUiState, actions: EditorActions, modifier: Modifier = Modifier) {
    val on = state.recipe.autoEnhance
    val colors = MaterialTheme.colorScheme
    Row(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp)
            .clip(CardShape)
            .border(if (on) 2.dp else 1.dp, if (on) colors.primary else colors.outlineVariant, CardShape)
            .clickable(role = Role.Button, onClick = actions.onToggleAutoEnhance)
            .padding(16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        Icon(Icons.Outlined.AutoAwesome, contentDescription = null, tint = colors.primary)
        Column(Modifier.weight(1f)) {
            Text("Auto enhance", style = MaterialTheme.typography.titleSmall)
            Text(
                "Sets exposure, contrast and colour from the photo. Tap again to undo it.",
                style = MaterialTheme.typography.bodySmall,
                color = colors.onSurfaceVariant,
            )
        }
        if (on) Icon(Icons.Filled.Check, contentDescription = "On", tint = colors.primary)
    }
}
