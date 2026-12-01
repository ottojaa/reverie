package com.reverie.app.ui.screens.editor

import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.reverie.app.data.api.ReverieApiException
import com.reverie.app.data.repository.DocumentRepository
import com.reverie.app.editor.android.PhotoUnreadableException
import com.reverie.app.editor.android.PreviewProxy
import com.reverie.app.editor.crop.AspectPreset
import com.reverie.app.editor.crop.CropBounds
import com.reverie.app.editor.crop.CropHandle
import com.reverie.app.editor.crop.CropMath
import com.reverie.app.editor.recipe.PhotoEditAdjust
import com.reverie.app.editor.recipe.PhotoEditCrop
import com.reverie.app.editor.recipe.PhotoEditFilterId
import com.reverie.app.editor.recipe.PhotoEditRecipe
import com.reverie.app.editor.render.ArrayPixels
import com.reverie.app.editor.render.AutoEnhance
import com.reverie.app.editor.save.SaveMode
import com.reverie.app.editor.save.SaveProgress
import com.reverie.app.editor.session.AdjustItem
import com.reverie.app.editor.session.EditHistory
import com.reverie.app.editor.session.FilterThumbnails
import com.reverie.app.editor.session.OpenedPhoto
import com.reverie.app.editor.session.PhotoEditOpener
import com.reverie.app.editor.session.PhotoEditSaver
import com.reverie.app.editor.session.PreviewRenderer
import com.reverie.app.editor.session.RecipeEdits
import dagger.hilt.android.lifecycle.HiltViewModel
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID
import javax.inject.Inject

/**
 * One editing session of one photo. The recipe lives in [EditHistory]; everything the screen changes goes through
 * [RecipeEdits] and [CropMath], so this class only decides what a tap means and keeps the preview current.
 *
 * A drag (slider, crop handle) makes many changes and one undo step: the first change opens the step, and
 * [gestureFinished] closes it.
 */
@HiltViewModel
class EditorViewModel @Inject constructor(
    savedStateHandle: SavedStateHandle,
    private val opener: PhotoEditOpener,
    private val saver: PhotoEditSaver,
    private val documentRepository: DocumentRepository,
) : ViewModel() {
    private val documentId: String = checkNotNull(savedStateHandle["id"])

    private val _state = MutableStateFlow(EditorUiState())
    val state: StateFlow<EditorUiState> = _state.asStateFlow()

    private val _preview = MutableStateFlow<PreviewFrame?>(null)
    val preview: StateFlow<PreviewFrame?> = _preview.asStateFlow()

    private val _tiles = MutableStateFlow<List<FilterTile>>(emptyList())
    val tiles: StateFlow<List<FilterTile>> = _tiles.asStateFlow()

    private var opened: OpenedPhoto? = null
    private var proxy: ArrayPixels? = null
    private var renderer: PreviewRenderer? = null
    private var gestureOpen = false
    private var lockRatio: Double? = null
    private var loading: Job? = null
    private var saving: Job? = null
    private var savingId: UUID? = null

    init {
        viewModelScope.launch { keepPreviewCurrent() }
        load()
    }

    // --- Loading ---

    private fun load() {
        loading?.cancel()
        loading = viewModelScope.launch {
            _state.value = EditorUiState()
            _preview.value = null
            _tiles.value = emptyList()
            try {
                val photo = opener.open(documentId) { fraction -> _state.update { it.copy(load = EditorLoad.Loading(fraction)) } }
                val small = withContext(Dispatchers.Default) { PreviewProxy.load(photo.file, photo.mimeType) }
                opened = photo
                proxy = small
                renderer = PreviewRenderer(small)
                lockRatio = null
                _state.value = EditorUiState(
                    load = EditorLoad.Ready,
                    history = EditHistory(photo.recipe),
                    openedWith = photo.recipe,
                    tab = EditorTab.SUGGESTIONS,
                    isEdited = photo.document.is_edited,
                )
                launch { _tiles.value = withContext(Dispatchers.Default) { tilesFor(small) } }
            } catch (e: CancellationException) {
                throw e
            } catch (e: PhotoUnreadableException) {
                failLoading("This photo cannot be edited on this phone.")
            } catch (e: ReverieApiException) {
                failLoading(e.userMessage())
            } catch (e: Exception) {
                failLoading("The photo could not be opened. Check your connection and try again.")
            }
        }
    }

    private fun failLoading(message: String) {
        _state.update { it.copy(load = EditorLoad.Failed(message)) }
    }

    fun retryLoading() = load()

    private fun tilesFor(photo: ArrayPixels): List<FilterTile> =
        FilterThumbnails.render(photo).map { (id, image) -> FilterTile(id, image.toImageBitmap()) }

    private suspend fun keepPreviewCurrent() {
        _state.map(::previewRecipeOf).distinctUntilChanged().collectLatest { recipe ->
            val current = renderer
            if (recipe == null || current == null) return@collectLatest
            val image = withContext(Dispatchers.Default) { current.render(recipe).toImageBitmap() }
            _preview.value = PreviewFrame(image, wholeFrame = recipe.crop == PhotoEditCrop.FULL)
        }
    }

    /** What the picture shows: the original while comparing, the whole tilted picture on the Crop tab, else the edit. */
    private fun previewRecipeOf(state: EditorUiState): PhotoEditRecipe? = when {
        state.load != EditorLoad.Ready -> null
        state.comparing -> PhotoEditRecipe.NONE
        state.tab == EditorTab.CROP -> state.recipe.copy(crop = PhotoEditCrop.FULL)
        else -> state.recipe
    }

    // --- Editing ---

    private fun push(next: PhotoEditRecipe) {
        gestureFinished()
        _state.update { it.copy(history = it.history.push(next)) }
    }

    private fun drag(change: (PhotoEditRecipe) -> PhotoEditRecipe) {
        val opening = !gestureOpen
        gestureOpen = true
        _state.update { s ->
            val history = if (opening) s.history.checkpoint() else s.history
            s.copy(history = history.replace(change(s.recipe)))
        }
    }

    /** Ends a drag: it was one undo step, and none if it ended where it began. */
    fun gestureFinished() {
        if (!gestureOpen) return
        gestureOpen = false
        _state.update { it.copy(history = it.history.withoutEmptyStep()) }
    }

    fun selectTab(tab: EditorTab) {
        gestureFinished()
        _state.update { it.copy(tab = tab) }
    }

    fun setComparing(comparing: Boolean) = _state.update { it.copy(comparing = comparing) }

    fun undo() {
        gestureFinished()
        _state.update { it.copy(history = it.history.undone()) }
    }

    fun redo() {
        gestureFinished()
        _state.update { it.copy(history = it.history.redone()) }
    }

    // Suggestions

    /** One tap picks the sliders from the photo; a second tap puts them back to nothing. */
    fun toggleAutoEnhance() {
        val photo = proxy ?: return
        val recipe = _state.value.recipe
        if (recipe.autoEnhance) return push(recipe.copy(adjust = PhotoEditAdjust(), autoEnhance = false))
        push(RecipeEdits.autoEnhance(recipe, photo, AutoEnhance::adjustFor))
    }

    // Adjust

    fun selectAdjustItem(item: AdjustItem) {
        gestureFinished()
        _state.update { it.copy(adjustItem = item) }
    }

    fun adjustChanged(value: Double) {
        val item = _state.value.adjustItem
        drag { RecipeEdits.setAdjust(it, item, value) }
    }

    fun adjustReset(item: AdjustItem) = push(RecipeEdits.resetAdjust(_state.value.recipe, item))

    // Filters

    /** Picks a filter; picking the one that is on opens its strength instead. A null id is no filter. */
    fun selectFilter(id: PhotoEditFilterId?) {
        val recipe = _state.value.recipe
        if (id != null && recipe.filter?.id == id) {
            _state.update { it.copy(filterStrengthOpen = !it.filterStrengthOpen) }
            return
        }
        push(RecipeEdits.setFilter(recipe, id))
        _state.update { it.copy(filterStrengthOpen = false) }
    }

    fun filterStrengthChanged(strength: Double) = drag { RecipeEdits.setFilterStrength(it, strength) }

    // Crop

    fun selectAspect(aspect: AspectPreset) {
        val photo = proxy ?: return
        val recipe = _state.value.recipe
        lockRatio = aspect.lockFor(originalAspect(recipe, photo))
        _state.update { it.copy(aspect = aspect) }
        val ratio = lockRatio ?: return
        push(recipe.copy(crop = CropMath.fitAspect(CropBounds(recipe, photo), recipe.crop, ratio)))
    }

    /** Moves the crop ([handle] null) or one of its handles, by fractions of the frame. */
    fun cropDragged(handle: CropHandle?, dx: Double, dy: Double) {
        val photo = proxy ?: return
        val lock = lockRatio
        drag { recipe ->
            val bounds = CropBounds(recipe, photo)
            val crop = if (handle == null) CropMath.move(bounds, recipe.crop, dx, dy)
            else CropMath.resize(bounds, recipe.crop, handle, dx, dy, lock)
            recipe.copy(crop = crop)
        }
    }

    fun straightenChanged(degrees: Double) {
        val photo = proxy ?: return
        drag { RecipeEdits.setStraighten(it, photo, degrees) }
    }

    fun rotate() {
        lockRatio = lockRatio?.let { 1 / it }
        push(RecipeEdits.rotate(_state.value.recipe))
    }

    fun flipHorizontal() = push(RecipeEdits.flipHorizontal(_state.value.recipe))

    fun flipVertical() = push(RecipeEdits.flipVertical(_state.value.recipe))

    fun resetCrop() {
        lockRatio = null
        _state.update { it.copy(aspect = AspectPreset.FREE) }
        push(RecipeEdits.resetCrop(_state.value.recipe))
    }

    private fun originalAspect(recipe: PhotoEditRecipe, photo: ArrayPixels): Double =
        CropBounds(recipe.copy(straightenDeg = 0.0), photo).frameAspect

    // --- Leaving ---

    /** Cancel or Back: asks first when there is something to lose. */
    fun requestClose() {
        gestureFinished()
        if (_state.value.work != null) return
        if (_state.value.isDirty) return showDialog(EditorDialog.Discard)
        _state.update { it.copy(finished = true) }
    }

    fun discardAndClose() = _state.update { it.copy(dialog = null, finished = true) }

    fun showDialog(dialog: EditorDialog) = _state.update { it.copy(dialog = dialog) }

    fun dismissDialog() = _state.update { it.copy(dialog = null) }

    /** The photo changed elsewhere: starts over from what the server has now, and the edits made here are dropped. */
    fun reload() = load()

    // --- Saving ---

    fun save(mode: SaveMode) {
        val photo = opened ?: return
        val state = _state.value
        if (state.work != null || state.load != EditorLoad.Ready) return
        gestureFinished()
        val recipe = _state.value.recipe
        saving = viewModelScope.launch {
            _state.update { it.copy(work = WorkStatus(mode, SaveProgress.Starting)) }
            try {
                val id = saver.start(photo, recipe, mode)
                savingId = id
                saver.observe(id).collect { progress -> onSaveProgress(mode, progress) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                endWork(EditorDialog.Problem("The photo could not be prepared for saving."))
            }
        }
    }

    private fun onSaveProgress(mode: SaveMode, progress: SaveProgress) = when (progress) {
        SaveProgress.Done -> _state.update { it.copy(work = null, finished = true) }
        SaveProgress.Conflict -> endWork(EditorDialog.Conflict)
        is SaveProgress.Failed -> endWork(EditorDialog.Problem(progress.message))
        else -> _state.update { it.copy(work = WorkStatus(mode, progress)) }
    }

    private fun endWork(dialog: EditorDialog) = _state.update { it.copy(work = null, dialog = dialog) }

    /** Stops a save the person no longer wants; the worker deletes what it made. */
    fun cancelSave() {
        saving?.cancel()
        savingId?.let(saver::cancel)
        _state.update { it.copy(work = null) }
    }

    fun revertToOriginal() {
        if (_state.value.work != null) return
        _state.update { it.copy(dialog = null, work = WorkStatus(null, SaveProgress.Starting)) }
        viewModelScope.launch {
            try {
                documentRepository.revertEdit(documentId)
                _state.update { it.copy(work = null, finished = true) }
            } catch (e: CancellationException) {
                throw e
            } catch (e: ReverieApiException) {
                endWork(EditorDialog.Problem(e.userMessage()))
            } catch (e: Exception) {
                endWork(EditorDialog.Problem("Reverting failed. Check your connection and try again."))
            }
        }
    }

    override fun onCleared() {
        // The save worker has a copy of its own, so the editor's working folder can always go.
        opened?.directory?.deleteRecursively()
    }
}
