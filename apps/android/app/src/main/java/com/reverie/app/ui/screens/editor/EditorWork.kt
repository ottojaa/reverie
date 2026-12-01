package com.reverie.app.ui.screens.editor

import com.reverie.app.data.api.ReverieApiException
import com.reverie.app.data.repository.DocumentRepository
import com.reverie.app.editor.recipe.PhotoEditRecipe
import com.reverie.app.editor.save.SaveMode
import com.reverie.app.editor.save.SaveProgress
import com.reverie.app.editor.session.OpenedPhoto
import com.reverie.app.editor.session.PhotoEditSaver
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import java.util.UUID

/** The work the editor waits on, a save or a revert: it starts it, follows it, and writes how it goes into [state]. */
internal class EditorWork(
    private val scope: CoroutineScope,
    private val state: MutableStateFlow<EditorUiState>,
    private val saver: PhotoEditSaver,
    private val documents: DocumentRepository,
    private val documentId: String,
) {
    private var saving: Job? = null
    private var savingId: UUID? = null

    fun save(photo: OpenedPhoto, recipe: PhotoEditRecipe, mode: SaveMode) {
        saving = scope.launch {
            state.update { it.copy(work = WorkStatus(mode, SaveProgress.Starting)) }
            try {
                val id = saver.start(photo, recipe, mode)
                savingId = id
                saver.observe(id).collect { progress -> onSaveProgress(mode, progress) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                end(EditorDialog.Problem("The photo could not be prepared for saving."))
            }
        }
    }

    private fun onSaveProgress(mode: SaveMode, progress: SaveProgress) = when (progress) {
        SaveProgress.Done -> state.update { it.copy(work = null, finished = true) }
        SaveProgress.Conflict -> end(EditorDialog.Conflict)
        is SaveProgress.Failed -> end(EditorDialog.Problem(progress.message))
        else -> state.update { it.copy(work = WorkStatus(mode, progress)) }
    }

    private fun end(dialog: EditorDialog) = state.update { it.copy(work = null, dialog = dialog) }

    fun cancel() {
        saving?.cancel()
        savingId?.let(saver::cancel)
        state.update { it.copy(work = null) }
    }

    fun revert() {
        if (state.value.work != null) return
        state.update { it.copy(dialog = null, work = WorkStatus(null, SaveProgress.Starting)) }
        scope.launch {
            try {
                documents.revertEdit(documentId)
                state.update { it.copy(work = null, finished = true) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: ReverieApiException) {
                end(EditorDialog.Problem(e.userMessage()))
            } catch (e: Exception) {
                end(EditorDialog.Problem("Reverting failed. Check your connection and try again."))
            }
        }
    }
}
