package com.reverie.app.ui.screens.search

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

/**
 * The offer to have a language model search for a file that wasn't found: under the last results, and under
 * "No results". [run] is never an answer here, as an answered page offers no second run.
 */
@Composable
fun SearchHarderRow(run: HarderRun, onSearchHarder: () -> Unit, modifier: Modifier = Modifier) {
    val failure = run as? HarderRun.Failed
    val isRunning = run == HarderRun.Running

    Column(
        modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        if (failure != null) Note(failure.message, MaterialTheme.colorScheme.error)
        // With no model set up there is nothing to offer.
        if (failure?.isUnavailable == true) return@Column

        Note(
            if (isRunning) "Trying other words for it. This can take a few seconds." else "Can't find it?",
            MaterialTheme.colorScheme.onSurfaceVariant,
        )
        OutlinedButton(onClick = onSearchHarder, enabled = !isRunning) {
            if (isRunning) {
                CircularProgressIndicator(Modifier.size(ButtonDefaults.IconSize), strokeWidth = 2.dp)
                Spacer(Modifier.width(ButtonDefaults.IconSpacing))
            }
            Text(if (isRunning) "Searching harder…" else "Search harder")
        }
    }
}

@Composable
private fun Note(text: String, color: Color) {
    Text(text, style = MaterialTheme.typography.bodyMedium, color = color, textAlign = TextAlign.Center)
}
