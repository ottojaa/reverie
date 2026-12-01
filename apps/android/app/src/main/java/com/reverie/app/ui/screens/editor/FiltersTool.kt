package com.reverie.app.ui.screens.editor

import androidx.compose.foundation.Image
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.reverie.app.editor.recipe.PhotoEditFilterId
import kotlin.math.roundToInt

private val TileShape = RoundedCornerShape(8.dp)

/** A caption, the strength slider of the selected filter when asked for, and a thumbnail for each filter. */
@Composable
fun FiltersTool(state: EditorUiState, tiles: List<FilterTile>, actions: EditorActions, modifier: Modifier = Modifier) {
    val filter = state.recipe.filter
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (filter != null && state.filterStrengthOpen) {
            Text(
                text = "${filterName(filter.id)} · ${(filter.strength * 100).roundToInt()}%",
                style = MaterialTheme.typography.titleSmall,
                modifier = Modifier.padding(horizontal = 16.dp),
            )
            Slider(
                value = filter.strength.toFloat(),
                onValueChange = { actions.onFilterStrength(it.toDouble()) },
                onValueChangeFinished = actions.onGestureFinished,
                modifier = Modifier.padding(horizontal = 16.dp),
            )
        } else {
            Text(
                text = caption(filter?.id),
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 16.dp),
            )
        }
        LazyRow(contentPadding = PaddingValues(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            items(tiles, key = { it.id?.name ?: "original" }) { tile ->
                FilterTileButton(tile, selected = tile.id == filter?.id, onClick = { actions.onFilter(tile.id) })
            }
        }
    }
}

private fun caption(selected: PhotoEditFilterId?): String =
    if (selected == null) "Original" else "${filterName(selected)} · tap again to set its strength"

@Composable
private fun FilterTileButton(tile: FilterTile, selected: Boolean, onClick: () -> Unit) {
    val outline = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant
    Column(Modifier.widthIn(min = 64.dp), horizontalAlignment = Alignment.CenterHorizontally) {
        Image(
            bitmap = tile.image,
            contentDescription = tile.id?.let(::filterName) ?: "Original",
            contentScale = ContentScale.Crop,
            modifier = Modifier
                .size(64.dp)
                .clip(TileShape)
                .border(if (selected) 2.dp else 1.dp, outline, TileShape)
                .semantics { this.selected = selected }
                .clickable(role = Role.Button, onClick = onClick),
        )
        Text(
            text = tile.id?.let(::filterName) ?: "Original",
            style = MaterialTheme.typography.labelSmall,
            color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            textAlign = TextAlign.Center,
            modifier = Modifier.padding(top = 4.dp),
        )
    }
}

internal fun filterName(id: PhotoEditFilterId): String = id.name.lowercase().replaceFirstChar { it.uppercase() }
