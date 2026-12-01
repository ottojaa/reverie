package com.reverie.app.ui.screens.editor

import com.reverie.app.editor.crop.AspectPreset
import com.reverie.app.editor.crop.CropHandle
import com.reverie.app.editor.recipe.PhotoEditFilterId
import com.reverie.app.editor.save.SaveMode
import com.reverie.app.editor.session.AdjustItem

/** Everything the editor's screen can ask for, so the layout can be drawn from a state alone. */
data class EditorActions(
    val onCancel: () -> Unit = {},
    val onCompare: (Boolean) -> Unit = {},
    val onUndo: () -> Unit = {},
    val onRedo: () -> Unit = {},
    val onSave: (SaveMode) -> Unit = {},
    val onRevert: () -> Unit = {},
    val onTab: (EditorTab) -> Unit = {},
    val onGestureFinished: () -> Unit = {},
    val onToggleAutoEnhance: () -> Unit = {},
    val onAdjustItem: (AdjustItem) -> Unit = {},
    val onAdjustValue: (Double) -> Unit = {},
    val onAdjustReset: (AdjustItem) -> Unit = {},
    val onFilter: (PhotoEditFilterId?) -> Unit = {},
    val onFilterStrength: (Double) -> Unit = {},
    val onAspect: (AspectPreset) -> Unit = {},
    val onCropDrag: (CropHandle?, Double, Double) -> Unit = { _, _, _ -> },
    val onStraighten: (Double) -> Unit = {},
    val onRotate: () -> Unit = {},
    val onFlipHorizontal: () -> Unit = {},
    val onFlipVertical: () -> Unit = {},
    val onResetCrop: () -> Unit = {},
    val onRetryLoading: () -> Unit = {},
    val onDialogDismiss: () -> Unit = {},
    val onDiscard: () -> Unit = {},
    val onConfirmRevert: () -> Unit = {},
    val onReload: () -> Unit = {},
    val onCancelSave: () -> Unit = {},
)
