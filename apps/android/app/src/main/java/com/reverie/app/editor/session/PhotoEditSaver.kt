package com.reverie.app.editor.session

import com.reverie.app.di.IoDispatcher
import com.reverie.app.editor.recipe.PhotoEditRecipe
import com.reverie.app.editor.recipe.PhotoEditRecipeJson
import com.reverie.app.editor.save.PhotoEditJob
import com.reverie.app.editor.save.PhotoEditScheduler
import com.reverie.app.editor.save.PhotoEditStaging
import com.reverie.app.editor.save.PhotoRenditionWriter
import com.reverie.app.editor.save.SaveMode
import com.reverie.app.editor.save.SaveProgress
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.transformWhile
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

/** Hands an edit to the save worker, with a copy of the photo of its own, and reports how the save goes. */
@Singleton
class PhotoEditSaver @Inject constructor(
    private val scheduler: PhotoEditScheduler,
    private val staging: PhotoEditStaging,
    @IoDispatcher private val io: CoroutineDispatcher,
) {
    /**
     * Queues the save of [recipe] on [photo]. The editor's own copy of the photo stays where it is, so the editor can
     * go on (after a failure, say); the worker gets another and deletes it when it ends.
     */
    suspend fun start(photo: OpenedPhoto, recipe: PhotoEditRecipe, mode: SaveMode): UUID {
        var made: PhotoEditJob? = null
        try {
            val job = withContext(io) { jobFor(photo, recipe, mode).also { made = it } }
            return scheduler.enqueue(job)
        } catch (e: Throwable) {
            // A cancel while the photo was copied, or a queue that refused: nobody will run the job, so nobody deletes it.
            made?.let { File(it.jobDirPath).deleteRecursively() }
            throw e
        }
    }

    private fun jobFor(photo: OpenedPhoto, recipe: PhotoEditRecipe, mode: SaveMode): PhotoEditJob {
        val directory = staging.newJobDir()
        val source = File(directory, "source")
        try {
            photo.file.copyTo(source, overwrite = true)
        } catch (e: Exception) {
            directory.deleteRecursively()
            throw e
        }
        val document = photo.document
        return PhotoEditJob(
            documentId = document.id,
            sourcePath = source.path,
            jobDirPath = directory.path,
            originalMimeType = photo.mimeType,
            recipeJson = PhotoEditRecipeJson.encode(recipe),
            // The hash of the file the editor was opened on: the server turns a save down if it is not current.
            baseFileHash = document.file_hash,
            mode = mode,
            folderId = document.folder_id,
            filename = EditedCopyName.of(document.original_filename, PhotoRenditionWriter.mimeTypeFor(photo.mimeType)),
        )
    }

    /** The save's progress, ending with the first of done, conflict or failed. */
    fun observe(id: UUID): Flow<SaveProgress> =
        scheduler.observe(id).transformWhile { progress ->
            emit(progress)
            !progress.isFinal()
        }

    fun cancel(id: UUID) = scheduler.cancel(id)

    private fun SaveProgress.isFinal() =
        this == SaveProgress.Done || this == SaveProgress.Conflict || this is SaveProgress.Failed
}
