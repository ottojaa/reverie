package com.reverie.app.ui.screens.trimmer

import android.graphics.BitmapFactory
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.reverie.app.data.api.DocumentsApi
import com.reverie.app.data.api.ReverieApiException
import com.reverie.app.data.api.ServerUrlProvider
import com.reverie.app.data.api.VideoChangedException
import com.reverie.app.data.repository.DocumentRepository
import com.reverie.app.data.trim.TrimJobFollower
import com.reverie.app.editor.video.OpenedVideo
import com.reverie.app.editor.video.TrimDecision
import com.reverie.app.editor.video.TrimMath
import com.reverie.app.editor.video.VideoOpening
import com.reverie.app.editor.video.VideoUnavailableException
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import javax.inject.Inject

/**
 * One trimming session of one video. The handles live in [TrimmerUiState.range], moved only through [TrimMath]; Save
 * asks the server to cut (it uploads nothing) and hands the job to [TrimJobFollower], which the viewer shows.
 */
@HiltViewModel
class TrimmerViewModel @Inject constructor(
    savedStateHandle: SavedStateHandle,
    private val documentsApi: DocumentsApi,
    private val documents: DocumentRepository,
    private val trimJobs: TrimJobFollower,
    private val serverUrls: ServerUrlProvider,
) : ViewModel() {
    private val documentId: String = checkNotNull(savedStateHandle["id"])

    private val _state = MutableStateFlow(TrimmerUiState())
    val state: StateFlow<TrimmerUiState> = _state.asStateFlow()

    /** The frames behind the handles; null until they arrive, or when the server cannot make them (trimming still works). */
    private val _filmstrip = MutableStateFlow<ImageBitmap?>(null)
    val filmstrip: StateFlow<ImageBitmap?> = _filmstrip.asStateFlow()

    private var loading: Job? = null

    init {
        load()
    }

    // --- Loading ---

    private fun load() {
        loading?.cancel()
        loading = viewModelScope.launch {
            _state.value = TrimmerUiState()
            _filmstrip.value = null
            try {
                val video = VideoOpening.open(documents.fetchDocument(documentId), serverUrls::toAbsolute)
                _state.value = TrimmerUiState(load = TrimmerLoad.Ready, video = video, range = video.range)
                launch { _filmstrip.value = fetchFilmstrip(video) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: VideoUnavailableException) {
                failLoading(e.message ?: GENERIC_LOAD_FAILURE)
            } catch (e: ReverieApiException) {
                failLoading(e.userMessage())
            }
        }
    }

    private fun failLoading(message: String) {
        _state.update { it.copy(load = TrimmerLoad.Failed(message)) }
    }

    private suspend fun fetchFilmstrip(video: OpenedVideo): ImageBitmap? = try {
        val bytes = documentsApi.filmstrip(documentId, FILMSTRIP_FRAMES, video.filmstripVersion)
        withContext(Dispatchers.Default) { BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.asImageBitmap() }
    } catch (e: CancellationException) {
        throw e
    } catch (e: ReverieApiException) {
        null
    }

    fun retryLoading() = load()

    // --- Handles ---

    /** The start handle is dragged to [proposedMs]; the preview shows where it landed. */
    fun moveStart(proposedMs: Long) = _state.update { s ->
        val range = TrimMath.moveStart(s.range, proposedMs, s.durationMs)
        s.copy(range = range, scrubMs = range.startMs)
    }

    fun moveEnd(proposedMs: Long) = _state.update { s ->
        val range = TrimMath.moveEnd(s.range, proposedMs, s.durationMs)
        s.copy(range = range, scrubMs = range.endMs)
    }

    // --- Leaving ---

    /** Cancel or Back: asks first when the handles were moved. */
    fun requestClose() {
        val s = _state.value
        if (s.saving) return
        if (s.isDirty) return showDialog(TrimmerDialog.Discard)
        _state.update { it.copy(finished = true) }
    }

    fun discardAndClose() = _state.update { it.copy(dialog = null, finished = true) }

    fun showDialog(dialog: TrimmerDialog) = _state.update { it.copy(dialog = dialog) }

    fun dismissDialog() = _state.update { it.copy(dialog = null) }

    /** The video changed elsewhere: starts over from what the server has now, and the handles set here are dropped. */
    fun reload() = load()

    // --- Saving ---

    /** Save: what the handles say, which is a trim, a revert, or nothing. */
    fun save() {
        val s = _state.value
        if (!s.canSave) return
        when (val decision = s.decision) {
            TrimDecision.NoOp -> Unit
            TrimDecision.Revert -> revert()
            is TrimDecision.Trim -> trim(decision, asCopy = false)
        }
    }

    fun saveCopy() {
        val s = _state.value
        if (!s.canSaveCopy) return
        trim(TrimDecision.Trim(TrimMath.toRecipe(s.range)), asCopy = true)
    }

    fun revertToOriginal() {
        val s = _state.value
        if (s.saving || !s.isEdited) return
        _state.update { it.copy(dialog = null) }
        revert()
    }

    private fun trim(decision: TrimDecision.Trim, asCopy: Boolean) {
        val video = _state.value.video ?: return
        launchSaving {
            val jobId = documentsApi.saveVideoTrim(documentId, decision.recipe, video.baseFileHash, asCopy)
            trimJobs.follow(documentId, jobId)
        }
    }

    private fun revert() = launchSaving { documents.revertEdit(documentId) }

    /** Runs [request] with the controls held, then closes; a failure says what happened and loses nothing. */
    private fun launchSaving(request: suspend () -> Unit) {
        _state.update { it.copy(saving = true, dialog = null) }
        viewModelScope.launch {
            try {
                request()
                _state.update { it.copy(saving = false, finished = true) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: VideoChangedException) {
                explainConflict()
            } catch (e: ReverieApiException) {
                _state.update { it.copy(saving = false, dialog = TrimmerDialog.Problem(e.userMessage())) }
            }
        }
    }

    /**
     * The server answers 409 both when the video is no longer the file that was opened and when a trim of it is already
     * running, so the document tells which: a trim still running is waited for, anything else is a change made elsewhere.
     */
    private suspend fun explainConflict() {
        val running = try {
            documents.fetchDocument(documentId).edit_job != null
        } catch (e: ReverieApiException) {
            false
        }
        _state.update { s ->
            if (!running) return@update s.copy(saving = false, dialog = TrimmerDialog.Conflict)
            s.copy(
                saving = false,
                video = s.video?.copy(trimRunning = true),
                dialog = TrimmerDialog.Problem("A trim of this video is already running. Try again when it has finished."),
            )
        }
    }

    private companion object {
        const val GENERIC_LOAD_FAILURE = "The video could not be opened."
    }
}
