package com.reverie.app.ui.screens.editor

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Flip
import androidx.compose.material.icons.outlined.RotateRight
import androidx.compose.material.icons.outlined.RestartAlt
import androidx.compose.material.icons.outlined.ArrowDropDown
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
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp
import com.reverie.app.editor.crop.AspectPreset
import kotlin.math.abs
import kotlin.math.roundToInt

/** Straighten, rotate, flip, reset and the aspect of the crop. The buttons wrap when the screen is too narrow. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun CropTool(state: EditorUiState, actions: EditorActions, modifier: Modifier = Modifier) {
    val recipe = state.recipe
    Column(modifier.fillMaxWidth().padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            CenteredSlider(
                value = recipe.straightenDeg.toFloat(),
                onValueChange = { actions.onStraighten(it.toDouble()) },
                onValueChangeFinished = actions.onGestureFinished,
                range = -45f..45f,
                modifier = Modifier.weight(1f),
            )
            Text(
                text = degrees(recipe.straightenDeg),
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(start = 12.dp),
            )
        }
        FlowRow(modifier = Modifier.fillMaxWidth(), verticalArrangement = Arrangement.Center, itemVerticalAlignment = Alignment.CenterVertically) {
            IconButton(onClick = actions.onRotate) { Icon(Icons.Outlined.RotateRight, contentDescription = "Rotate 90°") }
            IconButton(onClick = actions.onFlipHorizontal) { Icon(Icons.Outlined.Flip, contentDescription = "Flip horizontally") }
            IconButton(onClick = actions.onFlipVertical) {
                Icon(Icons.Outlined.Flip, contentDescription = "Flip vertically", modifier = Modifier.graphicsLayer(rotationZ = 90f))
            }
            AspectPicker(state.aspect, actions.onAspect)
            TextButton(onClick = actions.onResetCrop) {
                Icon(Icons.Outlined.RestartAlt, contentDescription = null)
                Text("Reset", modifier = Modifier.padding(start = 4.dp))
            }
        }
    }
}

@Composable
private fun AspectPicker(selected: AspectPreset, onSelect: (AspectPreset) -> Unit) {
    var open by remember { mutableStateOf(false) }
    TextButton(onClick = { open = true }) {
        Text("Aspect: ${selected.label}")
        Icon(Icons.Outlined.ArrowDropDown, contentDescription = null)
    }
    DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
        AspectPreset.entries.forEach { preset ->
            DropdownMenuItem(
                text = { Text(preset.label) },
                onClick = {
                    open = false
                    onSelect(preset)
                },
            )
        }
    }
}

/** "−4°", "0°", "12.5°": a whole number when the tilt is one, else one decimal. */
internal fun degrees(value: Double): String {
    val rounded = (value * 10).roundToInt() / 10.0
    val text = if (rounded == rounded.roundToInt().toDouble()) rounded.roundToInt().toString() else rounded.toString()
    return text.replace("-", "−") + "°"
}
