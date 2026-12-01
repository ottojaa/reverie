package com.reverie.app.ui.screens.editor

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.unit.dp

/** A slider over a range around zero whose bar is filled from the middle out, so it shows which way it was moved. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun CenteredSlider(
    value: Float,
    onValueChange: (Float) -> Unit,
    onValueChangeFinished: () -> Unit,
    range: ClosedFloatingPointRange<Float>,
    modifier: Modifier = Modifier,
) {
    val active = MaterialTheme.colorScheme.primary
    val inactive = MaterialTheme.colorScheme.surfaceContainerHighest
    Slider(
        value = value,
        onValueChange = onValueChange,
        onValueChangeFinished = onValueChangeFinished,
        valueRange = range,
        modifier = modifier,
        track = { state ->
            Canvas(Modifier.fillMaxWidth().height(6.dp)) {
                val round = CornerRadius(size.height / 2)
                drawRoundRect(inactive, Offset.Zero, size, round)
                val span = range.endInclusive - range.start
                val middle = size.width * (0f - range.start) / span
                val thumb = size.width * (state.value - range.start) / span
                val from = minOf(middle, thumb)
                drawRoundRect(active, Offset(from, 0f), Size(kotlin.math.abs(thumb - middle), size.height), round)
            }
        },
    )
}
