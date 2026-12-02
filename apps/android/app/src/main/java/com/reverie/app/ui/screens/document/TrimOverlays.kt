package com.reverie.app.ui.screens.document

import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.reverie.app.data.trim.TrimJobState
import com.reverie.app.ui.screens.viewer.DocumentViewModel
import kotlinx.coroutines.launch

const val TRIMMING_LABEL = "Trimming…"
const val TRIM_FAILED_MESSAGE = "The trim did not work. The video is as it was."
const val TRIM_CONFLICT_MESSAGE = "This video changed elsewhere while it was being trimmed, so the trim was dropped."

/** Over the video while the server cuts it. It takes the touches, so the old cut is not played while the new one is made. */
@Composable
fun TrimmingOverlay(modifier: Modifier = Modifier) {
    Box(
        modifier = modifier
            .background(Color.Black.copy(alpha = 0.6f))
            .pointerInput(Unit) { detectTapGestures { } }
            .semantics { liveRegion = LiveRegionMode.Polite },
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            CircularProgressIndicator(Modifier.size(32.dp), color = Color.White)
            Spacer(Modifier.height(12.dp))
            Text(
                TRIMMING_LABEL,
                style = MaterialTheme.typography.titleMedium,
                color = Color.White,
                modifier = Modifier.padding(horizontal = 24.dp),
            )
        }
    }
}

/** The outcome to tell about while [currentId] shows: only its own, and never a running trim. */
internal fun outcomeToShow(states: Map<String, TrimJobState>, currentId: String): TrimJobState? =
    states[currentId]?.takeUnless { it is TrimJobState.Pending }

/**
 * Tells how a trim ended, once, while the video it belongs to shows: a copy opens, a failed or dropped trim says so in
 * the snackbar. An outcome of another video waits for that video, and is dropped when nobody shows it in time.
 */
@Composable
internal fun TrimOutcomes(
    viewModel: DocumentViewModel,
    currentId: String,
    snackbar: SnackbarHostState,
    onOpenCopy: (documentId: String) -> Unit,
) {
    val states by viewModel.trimStates.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    val open by rememberUpdatedState(onOpenCopy)
    LaunchedEffect(states, currentId) {
        viewModel.dismissStaleTrimStates()
        val state = outcomeToShow(viewModel.trimStates.value, currentId) ?: return@LaunchedEffect
        when (state) {
            is TrimJobState.Copied -> open(state.newDocumentId)
            TrimJobState.Failed -> scope.launch { snackbar.showSnackbar(TRIM_FAILED_MESSAGE) }
            TrimJobState.Conflict -> scope.launch { snackbar.showSnackbar(TRIM_CONFLICT_MESSAGE) }
            is TrimJobState.Pending -> return@LaunchedEffect
        }
        viewModel.dismissTrimState(currentId)
    }
}
