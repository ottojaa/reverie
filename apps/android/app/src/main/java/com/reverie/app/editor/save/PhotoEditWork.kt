package com.reverie.app.editor.save

import androidx.work.Data
import androidx.work.WorkInfo
import androidx.work.workDataOf

/** What a save is told to do, and how it reports back. Both travel as WorkManager data. */
enum class SaveMode { REPLACE, COPY }

/** The input of a [PhotoEditWorker]. The recipe is a few hundred bytes of JSON, well inside the data limit. */
data class PhotoEditJob(
    val documentId: String,
    val sourcePath: String,
    val jobDirPath: String,
    val originalMimeType: String,
    val recipeJson: String,
    val baseFileHash: String,
    val mode: SaveMode,
    val folderId: String?,
    val filename: String,
) {
    fun toData(): Data = workDataOf(
        DOCUMENT_ID to documentId,
        SOURCE_PATH to sourcePath,
        JOB_DIR to jobDirPath,
        MIME_TYPE to originalMimeType,
        RECIPE to recipeJson,
        BASE_FILE_HASH to baseFileHash,
        MODE to mode.name,
        FOLDER_ID to folderId,
        FILENAME to filename,
    )

    companion object {
        const val DOCUMENT_ID = "document_id"
        const val SOURCE_PATH = "source_path"
        const val JOB_DIR = "job_dir"
        const val MIME_TYPE = "mime_type"
        const val RECIPE = "recipe"
        const val BASE_FILE_HASH = "base_file_hash"
        const val MODE = "mode"
        const val FOLDER_ID = "folder_id"
        const val FILENAME = "filename"
    }
}

/** Where a save is, as the editor shows it. */
sealed interface SaveProgress {
    /** Waiting for the worker to start, or copying the photo in. */
    data object Starting : SaveProgress
    data class Rendering(val percent: Int) : SaveProgress
    data class Uploading(val percent: Int) : SaveProgress
    data object Done : SaveProgress

    /** The photo changed elsewhere after the editor opened it: nothing was overwritten. */
    data object Conflict : SaveProgress
    data class Failed(val message: String) : SaveProgress
}

/** The keys of a worker's progress and result data, and how they read back as a [SaveProgress]. */
object PhotoEditWork {
    const val PHASE = "phase"
    const val PERCENT = "percent"
    const val OUTCOME = "outcome"
    const val MESSAGE = "message"

    const val PHASE_RENDERING = "rendering"
    const val PHASE_UPLOADING = "uploading"
    const val OUTCOME_CONFLICT = "conflict"

    fun progressOf(info: WorkInfo): SaveProgress = when (info.state) {
        WorkInfo.State.SUCCEEDED -> SaveProgress.Done
        WorkInfo.State.CANCELLED -> SaveProgress.Failed("The save was cancelled.")
        WorkInfo.State.FAILED -> failureOf(info.outputData)
        WorkInfo.State.RUNNING -> runningOf(info.progress)
        WorkInfo.State.ENQUEUED, WorkInfo.State.BLOCKED -> SaveProgress.Starting
    }

    private fun failureOf(data: Data): SaveProgress {
        if (data.getString(OUTCOME) == OUTCOME_CONFLICT) return SaveProgress.Conflict
        return SaveProgress.Failed(data.getString(MESSAGE) ?: "Saving failed.")
    }

    private fun runningOf(data: Data): SaveProgress {
        val percent = data.getInt(PERCENT, 0)
        return when (data.getString(PHASE)) {
            PHASE_RENDERING -> SaveProgress.Rendering(percent)
            PHASE_UPLOADING -> SaveProgress.Uploading(percent)
            else -> SaveProgress.Starting
        }
    }
}
