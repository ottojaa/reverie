package com.reverie.app.ui.screens.trimmer

import androidx.compose.runtime.Immutable
import com.reverie.app.editor.video.OpenedVideo
import com.reverie.app.editor.video.TrimDecision
import com.reverie.app.editor.video.TrimMath
import com.reverie.app.editor.video.TrimRange

sealed interface TrimmerLoad {
    data object Loading : TrimmerLoad

    /** [UiState.video] is set. */
    data object Ready : TrimmerLoad

    data class Failed(val message: String) : TrimmerLoad
}

sealed interface TrimmerDialog {
    /** Leaving would lose the handles' new places. */
    data object Discard : TrimmerDialog

    data object Revert : TrimmerDialog

    /** The video changed elsewhere after it was opened: nothing was saved. */
    data object Conflict : TrimmerDialog

    data class Problem(val message: String) : TrimmerDialog
}

/** Everything the trimmer screen draws. */
@Immutable
data class TrimmerUiState(
    val load: TrimmerLoad = TrimmerLoad.Loading,
    val video: OpenedVideo? = null,
    /** Where the handles are now. */
    val range: TrimRange = TrimRange(0, 0),
    /** The time the preview should show: where a handle was last dragged to. */
    val scrubMs: Long? = null,
    val dialog: TrimmerDialog? = null,
    /** The request to the server is on its way. */
    val saving: Boolean = false,
    /** The trimmer is done: the screen closes. */
    val finished: Boolean = false,
) {
    val durationMs: Long get() = video?.durationMs ?: 0
    val isEdited: Boolean get() = video?.isEdited == true
    private val ready: Boolean get() = load == TrimmerLoad.Ready && video != null

    /** What Save would do with the handles where they are. */
    val decision: TrimDecision
        get() {
            val opened = video ?: return TrimDecision.NoOp
            return TrimMath.decide(range, opened.range, opened.durationMs, opened.isEdited)
        }

    /** The handles are not where the trimmer opened them: leaving asks first. */
    val isDirty: Boolean get() = ready && range != video?.range

    private val busy: Boolean get() = saving || video?.trimRunning == true

    val canSave: Boolean get() = ready && !busy && decision != TrimDecision.NoOp

    /** A copy of the kept part: not offered for the whole video, which is what the original already is. */
    val canSaveCopy: Boolean get() = ready && !busy && !TrimMath.isFull(range, durationMs)

    val canRevert: Boolean get() = ready && isEdited && !saving
}

/** What the trimmer's controls can do. Defaults are no-ops so a screenshot test names only what it draws. */
data class TrimmerActions(
    val onCancel: () -> Unit = {},
    val onSave: () -> Unit = {},
    val onSaveCopy: () -> Unit = {},
    val onRevert: () -> Unit = {},
    val onStartMoved: (Long) -> Unit = {},
    val onEndMoved: (Long) -> Unit = {},
    val onRetry: () -> Unit = {},
    val onDialogDismiss: () -> Unit = {},
    val onDiscard: () -> Unit = {},
    val onConfirmRevert: () -> Unit = {},
    val onReload: () -> Unit = {},
)
