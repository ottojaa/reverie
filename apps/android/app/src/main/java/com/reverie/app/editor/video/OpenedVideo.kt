package com.reverie.app.editor.video

import com.reverie.app.data.api.model.DocumentDto
import com.reverie.app.editor.recipe.InvalidRecipeException

/** The trimmer cannot open this video: [message] says why, for the person. */
class VideoUnavailableException(message: String, cause: Throwable? = null) : Exception(message, cause)

/** What the trimmer works on, read from the video's detail record. All times are on the ORIGINAL's timeline. */
data class OpenedVideo(
    /** The `file_hash` the trimmer opened: a save is only accepted while the video still is that file. */
    val baseFileHash: String,
    val durationMs: Long,
    /** Where the handles start: the stored trim, or the whole video. */
    val range: TrimRange,
    val isEdited: Boolean,
    /** What the preview plays: the original, never the trimmed file. */
    val previewUrl: String,
    val previewIsStream: Boolean,
    /** The start of the original's hash, which pins the filmstrip to the video it was cut from. */
    val filmstripVersion: String,
    /** A trim of this video is already queued or running on the server. */
    val trimRunning: Boolean,
)

object VideoOpening {
    private const val FILMSTRIP_VERSION_LENGTH = 16

    /** [toAbsolute] makes a signed URL the server sent usable by the player. */
    fun open(document: DocumentDto, toAbsolute: (String) -> String): OpenedVideo {
        val edit = document.video_edit
        // An edited video's own length is the trimmed length: the handles live on the original's.
        val seconds = (if (edit != null) edit.original_duration_seconds else document.duration_seconds)
            ?: throw VideoUnavailableException("The length of this video is not known yet.")
        val durationMs = TrimMath.durationMs(seconds)
        if (durationMs <= 0) throw VideoUnavailableException("The length of this video is not known yet.")

        val stream = if (edit != null) edit.original_hls_url else document.hls_url
        val url = stream ?: (if (edit != null) edit.original_url else document.file_url)
            ?: throw VideoUnavailableException("This video cannot be played right now.")

        val range = try {
            edit?.let { TrimMath.toRange(it.trimRecipe(), durationMs) } ?: TrimMath.full(durationMs)
        } catch (e: InvalidRecipeException) {
            throw VideoUnavailableException("The trim of this video could not be read.", e)
        }
        return OpenedVideo(
            baseFileHash = document.file_hash,
            durationMs = durationMs,
            range = range,
            isEdited = edit != null,
            previewUrl = toAbsolute(url),
            previewIsStream = stream != null,
            filmstripVersion = (edit?.original_file_hash ?: document.file_hash).take(FILMSTRIP_VERSION_LENGTH),
            trimRunning = document.edit_job != null,
        )
    }
}
