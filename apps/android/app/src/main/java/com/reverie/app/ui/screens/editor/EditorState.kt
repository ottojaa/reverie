package com.reverie.app.ui.screens.editor

import androidx.compose.ui.graphics.ImageBitmap
import com.reverie.app.editor.crop.AspectPreset
import com.reverie.app.editor.recipe.PhotoEditFilterId
import com.reverie.app.editor.recipe.PhotoEditRecipe
import com.reverie.app.editor.save.SaveMode
import com.reverie.app.editor.save.SaveProgress
import com.reverie.app.editor.session.AdjustItem
import com.reverie.app.editor.session.EditHistory

enum class EditorTab(val label: String) {
    SUGGESTIONS("Suggestions"),
    CROP("Crop"),
    ADJUST("Adjust"),
    FILTERS("Filters"),
}

/** How far the photo is on its way into the editor. */
sealed interface EditorLoad {
    /** [fraction] is null until the server says how big the file is. */
    data class Loading(val fraction: Float? = null) : EditorLoad
    data object Ready : EditorLoad
    data class Failed(val message: String) : EditorLoad
}

/** A question or a message that stops the editor until it is answered. */
sealed interface EditorDialog {
    data object Discard : EditorDialog
    data object Revert : EditorDialog

    /** The photo was changed elsewhere after the editor opened it. */
    data object Conflict : EditorDialog
    data class Problem(val message: String) : EditorDialog
}

/** A save, or a revert, that is under way. */
data class WorkStatus(val mode: SaveMode?, val progress: SaveProgress)

/** The picture on screen; [wholeFrame] says it shows the whole frame, so the crop rectangle can be drawn over it. */
data class PreviewFrame(val image: ImageBitmap, val wholeFrame: Boolean)

/** A tile of the Filters tab; [id] null is the photo without a filter. */
data class FilterTile(val id: PhotoEditFilterId?, val image: ImageBitmap)

data class EditorUiState(
    val load: EditorLoad = EditorLoad.Loading(),
    val history: EditHistory = EditHistory(PhotoEditRecipe.NONE),
    val openedWith: PhotoEditRecipe = PhotoEditRecipe.NONE,
    val tab: EditorTab = EditorTab.CROP,
    val adjustItem: AdjustItem = AdjustItem.EXPOSURE,
    val aspect: AspectPreset = AspectPreset.FREE,
    val comparing: Boolean = false,
    /** The strength slider of the selected filter is showing. */
    val filterStrengthOpen: Boolean = false,
    val isEdited: Boolean = false,
    val work: WorkStatus? = null,
    val dialog: EditorDialog? = null,
    val finished: Boolean = false,
) {
    val recipe: PhotoEditRecipe get() = history.current

    /** True when the recipe is not the one the editor opened with: there is something to save, or to lose. */
    val isDirty: Boolean get() = recipe != openedWith
}
