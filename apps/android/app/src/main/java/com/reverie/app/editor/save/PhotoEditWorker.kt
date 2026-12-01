package com.reverie.app.editor.save

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.ServiceInfo
import androidx.core.app.NotificationCompat
import androidx.hilt.work.HiltWorker
import androidx.work.CoroutineWorker
import androidx.work.ForegroundInfo
import androidx.work.WorkInfo
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.reverie.app.R
import com.reverie.app.data.api.DocumentsApi
import com.reverie.app.data.api.PhotoChangedException
import com.reverie.app.data.api.ReverieApiException
import com.reverie.app.data.api.UploadApi
import com.reverie.app.data.api.model.ConflictStrategy
import com.reverie.app.data.api.model.DocumentScope
import com.reverie.app.data.processing.ProcessingTracker
import com.reverie.app.data.repository.DocumentRepository
import com.reverie.app.data.repository.FolderRepository
import com.reverie.app.editor.android.PhotoUnreadableException
import com.reverie.app.editor.recipe.PhotoEditRecipeJson
import dagger.assisted.Assisted
import dagger.assisted.AssistedInject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import java.io.File
import java.util.UUID

/**
 * Renders an edit at full resolution and sends it, as a foreground `dataSync` service so the save survives the
 * screen turning off. It works on its own copy of the photo (see [PhotoEditStaging]) and deletes everything it made
 * when it ends, however it ends. It never retries by itself: a failure is reported to the editor, which says so.
 */
@HiltWorker
class PhotoEditWorker @AssistedInject constructor(
    @Assisted appContext: Context,
    @Assisted params: WorkerParameters,
    private val documentsApi: DocumentsApi,
    private val uploadApi: UploadApi,
    private val documentRepository: DocumentRepository,
    private val folderRepository: FolderRepository,
    private val processingTracker: ProcessingTracker,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val job = readJob() ?: return fail("Saving failed.")
        val jobDir = File(job.jobDirPath)
        return try {
            setForeground(foregroundInfo())
            val rendition = render(job, jobDir)
            send(job, rendition)
            Result.success()
        } catch (e: CancellationException) {
            throw e
        } catch (e: PhotoChangedException) {
            Result.failure(workDataOf(PhotoEditWork.OUTCOME to PhotoEditWork.OUTCOME_CONFLICT))
        } catch (e: PhotoUnreadableException) {
            fail("This photo cannot be edited on this phone.")
        } catch (e: ReverieApiException) {
            fail(e.userMessage())
        } catch (e: OutOfMemoryError) {
            fail("The photo is too large to save on this phone.")
        } catch (e: Exception) {
            fail("Saving failed. Check your connection and try again.")
        } finally {
            if (isFinished()) {
                File(job.sourcePath).delete()
                jobDir.deleteRecursively()
            }
        }
    }

    /**
     * False when WorkManager only paused the work (the network went, the system wanted the slot): it runs the job again
     * and the rerun needs the photo. True after an outcome, or when the app itself cancelled the save.
     */
    private fun isFinished(): Boolean = !isStopped || stopReason == WorkInfo.STOP_REASON_CANCELLED_BY_APP

    private suspend fun render(job: PhotoEditJob, jobDir: File): Rendition {
        val context = currentCoroutineContext()
        reportProgress(PhotoEditWork.PHASE_RENDERING, 0)
        return PhotoRenditionWriter.write(
            source = File(job.sourcePath),
            originalMimeType = job.originalMimeType,
            recipe = PhotoEditRecipeJson.decode(job.recipeJson),
            workDir = jobDir,
            // The renderer is not suspending, so the update goes out as a future; the next one replaces it.
            onProgress = { percent ->
                setProgressAsync(workDataOf(PhotoEditWork.PHASE to PhotoEditWork.PHASE_RENDERING, PhotoEditWork.PERCENT to percent))
            },
            checkCancelled = { context.ensureActive() },
        )
    }

    private suspend fun reportProgress(phase: String, percent: Int) {
        setProgress(workDataOf(PhotoEditWork.PHASE to phase, PhotoEditWork.PERCENT to percent))
    }

    private suspend fun send(job: PhotoEditJob, rendition: Rendition) {
        reportProgress(PhotoEditWork.PHASE_UPLOADING, 0)
        var last = -1
        val onProgress: suspend (Long, Long) -> Unit = { sent, total ->
            val percent = if (total > 0) (sent * 100 / total).toInt().coerceIn(0, 100) else 0
            if (percent != last) {
                last = percent
                reportProgress(PhotoEditWork.PHASE_UPLOADING, percent)
            }
        }
        when (job.mode) {
            SaveMode.REPLACE -> {
                val saved = documentsApi.saveEdit(
                    id = job.documentId,
                    rendition = rendition.file,
                    mimeType = rendition.mimeType,
                    recipe = PhotoEditRecipeJson.decode(job.recipeJson),
                    baseFileHash = job.baseFileHash,
                    onProgress = onProgress,
                )
                documentRepository.absorbEdited(saved)
            }
            SaveMode.COPY -> saveCopy(job, rendition, onProgress)
        }
    }

    /** Uploads the rendition beside the photo, the way the app's uploads do, and brings the new document in. */
    private suspend fun saveCopy(job: PhotoEditJob, rendition: Rendition, onProgress: suspend (Long, Long) -> Unit) {
        uploadApi.uploadFile(
            sessionId = UUID.randomUUID().toString(),
            folderId = job.folderId,
            file = rendition.file,
            filename = job.filename,
            mimeType = rendition.mimeType,
            conflictStrategy = ConflictStrategy.KEEP_BOTH.wire,
            onProgress = onProgress,
        )
        // Swallowed: the copy is saved, and a refresh hiccup must not report it as failed.
        runCatching { documentRepository.refresh(DocumentScope.of(job.folderId), limit = 30, offset = 0) }
        runCatching { folderRepository.refresh() }
        processingTracker.refresh()
    }

    private fun readJob(): PhotoEditJob? {
        val data = inputData
        return PhotoEditJob(
            documentId = data.getString(PhotoEditJob.DOCUMENT_ID) ?: return null,
            sourcePath = data.getString(PhotoEditJob.SOURCE_PATH) ?: return null,
            jobDirPath = data.getString(PhotoEditJob.JOB_DIR) ?: return null,
            originalMimeType = data.getString(PhotoEditJob.MIME_TYPE) ?: return null,
            recipeJson = data.getString(PhotoEditJob.RECIPE) ?: return null,
            baseFileHash = data.getString(PhotoEditJob.BASE_FILE_HASH) ?: return null,
            mode = SaveMode.entries.firstOrNull { it.name == data.getString(PhotoEditJob.MODE) } ?: return null,
            folderId = data.getString(PhotoEditJob.FOLDER_ID),
            filename = data.getString(PhotoEditJob.FILENAME) ?: return null,
        )
    }

    private fun fail(message: String): Result = Result.failure(workDataOf(PhotoEditWork.MESSAGE to message))

    private fun foregroundInfo(): ForegroundInfo {
        ensureChannel()
        val notification = NotificationCompat.Builder(applicationContext, CHANNEL_ID)
            .setContentTitle("Saving your edit")
            .setContentText("Reverie is rendering and uploading the photo")
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setOngoing(true)
            .setProgress(0, 0, true)
            .build()
        return ForegroundInfo(NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC)
    }

    private fun ensureChannel() {
        val manager = applicationContext.getSystemService(NotificationManager::class.java)
        if (manager.getNotificationChannel(CHANNEL_ID) != null) return
        manager.createNotificationChannel(NotificationChannel(CHANNEL_ID, "Uploads", NotificationManager.IMPORTANCE_LOW))
    }

    private companion object {
        const val CHANNEL_ID = "reverie_uploads"
        const val NOTIFICATION_ID = 44
    }
}
