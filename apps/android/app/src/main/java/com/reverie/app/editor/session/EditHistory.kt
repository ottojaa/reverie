package com.reverie.app.editor.session

import com.reverie.app.editor.recipe.PhotoEditRecipe

/**
 * The recipe as it is now, with what undo and redo can go back and forward to. Immutable: every change returns a new
 * history. A gesture that makes many small changes (a slider drag) is one step: [checkpoint] once when it starts,
 * then [replace] for each change.
 */
data class EditHistory(
    val current: PhotoEditRecipe,
    val undo: List<PhotoEditRecipe> = emptyList(),
    val redo: List<PhotoEditRecipe> = emptyList(),
) {
    val canUndo: Boolean get() = undo.isNotEmpty()
    val canRedo: Boolean get() = redo.isNotEmpty()

    /** Remembers the current recipe as a step to go back to, and forgets what redo held. */
    fun checkpoint(): EditHistory = copy(undo = (undo + current).takeLast(LIMIT), redo = emptyList())

    /** Puts [recipe] in place of the current one without making a step. */
    fun replace(recipe: PhotoEditRecipe): EditHistory = copy(current = recipe)

    /** One step: [recipe] becomes current, and the recipe it replaced can be undone to. */
    fun push(recipe: PhotoEditRecipe): EditHistory = if (recipe == current) this else checkpoint().replace(recipe)

    fun undone(): EditHistory = if (!canUndo) this else EditHistory(undo.last(), undo.dropLast(1), redo + current)

    fun redone(): EditHistory = if (!canRedo) this else EditHistory(redo.last(), undo + current, redo.dropLast(1))

    /** A gesture that changed nothing leaves its checkpoint behind; this takes it away again. */
    fun withoutEmptyStep(): EditHistory = if (undo.lastOrNull() == current) copy(undo = undo.dropLast(1)) else this

    private companion object {
        const val LIMIT = 100
    }
}
