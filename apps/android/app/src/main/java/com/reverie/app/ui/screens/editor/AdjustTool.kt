package com.reverie.app.ui.screens.editor

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.reverie.app.editor.session.AdjustItem
import kotlin.math.roundToInt

/** The name and value of the selected adjustment, its one slider, and a round button for each of the eleven. */
@Composable
fun AdjustTool(state: EditorUiState, actions: EditorActions, modifier: Modifier = Modifier) {
    val adjust = state.recipe.adjust
    val item = state.adjustItem
    val value = item.valueIn(adjust)
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(item.label, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
            Text(signed(value), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.primary)
        }
        CenteredSlider(
            value = value.toFloat(),
            onValueChange = { actions.onAdjustValue(it.toDouble()) },
            onValueChangeFinished = actions.onGestureFinished,
            range = -100f..100f,
            modifier = Modifier.padding(horizontal = 16.dp),
        )
        LazyRow(
            contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            items(AdjustItem.entries) { entry ->
                AdjustButton(
                    item = entry,
                    value = entry.valueIn(adjust),
                    selected = entry == item,
                    onSelect = { actions.onAdjustItem(entry) },
                    onReset = { actions.onAdjustReset(entry) },
                )
            }
        }
    }
}

/**
 * A round button: filled when selected, ringed in the accent with its value when the adjustment is changed. A tap
 * selects it and a double tap puts it back to 0.
 */
@Composable
private fun AdjustButton(item: AdjustItem, value: Double, selected: Boolean, onSelect: () -> Unit, onReset: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    val changed = value != 0.0
    val ring = when {
        changed -> BorderStroke(2.dp, colors.primary)
        else -> BorderStroke(1.dp, colors.outlineVariant)
    }
    Column(Modifier.widthIn(min = 64.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Box(
            modifier = Modifier
                .size(48.dp)
                .clip(CircleShape)
                .background(if (selected) colors.primary else colors.surface)
                .border(ring, CircleShape)
                .semantics {
                    role = Role.Button
                    this.selected = selected
                    contentDescription = item.label + (if (changed) ", " + signed(value) else "")
                }
                .pointerInput(item) { detectTapGestures(onTap = { onSelect() }, onDoubleTap = { onReset() }) },
            contentAlignment = Alignment.Center,
        ) {
            Text(
                text = if (changed) signed(value) else "0",
                style = MaterialTheme.typography.labelMedium,
                color = if (selected) colors.onPrimary else colors.onSurface,
            )
        }
        Text(
            text = item.label,
            style = MaterialTheme.typography.labelSmall,
            color = colors.onSurfaceVariant,
            maxLines = 1,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 4.dp),
        )
    }
}

internal fun signed(value: Double): String {
    val whole = value.roundToInt()
    return if (whole > 0) "+$whole" else whole.toString().replace("-", "−")
}
