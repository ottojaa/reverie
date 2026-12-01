package com.reverie.app.editor.session

import com.reverie.app.data.api.ServerUrlProvider
import com.reverie.app.data.api.model.DocumentDto
import com.reverie.app.data.api.throwIfError
import com.reverie.app.data.repository.DocumentRepository
import com.reverie.app.di.IoDispatcher
import com.reverie.app.editor.android.PhotoUnreadableException
import com.reverie.app.editor.recipe.PhotoEditRecipe
import com.reverie.app.editor.save.PhotoEditStaging
import io.ktor.client.HttpClient
import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsChannel
import io.ktor.http.contentLength
import io.ktor.utils.io.jvm.javaio.toInputStream
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.withContext
import java.io.File
import javax.inject.Inject
import javax.inject.Singleton

/**
 * A photo opened for editing: the document as the server has it now, and the file to edit. For an edited photo that
 * file is the untouched original, with the recipe of the edit; otherwise it is the shown file and the recipe is empty.
 * [directory] is the editing session's working folder, which holds [file].
 */
class OpenedPhoto(
    val document: DocumentDto,
    val file: File,
    val mimeType: String,
    val recipe: PhotoEditRecipe,
    val directory: File,
)

/** Fetches what the editor needs: the document, and the photo in the session's own folder. */
@Singleton
class PhotoEditOpener @Inject constructor(
    private val client: HttpClient,
    private val serverUrlProvider: ServerUrlProvider,
    private val documentRepository: DocumentRepository,
    private val staging: PhotoEditStaging,
    @IoDispatcher private val io: CoroutineDispatcher,
) {
    /** [onProgress] gets the download fraction while the server says how long the file is. */
    suspend fun open(documentId: String, onProgress: (Float) -> Unit): OpenedPhoto = withContext(io) {
        val document = documentRepository.fetchDocument(documentId)
        val edit = document.edit
        val mimeType = edit?.original_mime_type ?: document.mime_type
        if (!mimeType.startsWith("image/")) throw PhotoUnreadableException("Only photos can be edited: $mimeType")
        val url = edit?.original_url ?: document.file_url ?: error("Document has no file URL: $documentId")
        val directory = staging.newSessionDir(documentId)
        val file = File(directory, SOURCE_NAME)
        download(absolute(url), file, onProgress)
        OpenedPhoto(document, file, mimeType, edit?.recipe ?: PhotoEditRecipe.NONE, directory)
    }

    private fun absolute(url: String) =
        if (url.startsWith("http")) url else serverUrlProvider.current().removeSuffix("/") + url

    private suspend fun download(url: String, target: File, onProgress: (Float) -> Unit) {
        val response = client.get(url)
        response.throwIfError()
        val total = response.contentLength()?.takeIf { it > 0 }
        response.bodyAsChannel().toInputStream().use { input ->
            target.outputStream().use { output ->
                val buffer = ByteArray(BUFFER_BYTES)
                var copied = 0L
                while (true) {
                    val read = input.read(buffer)
                    if (read < 0) break
                    output.write(buffer, 0, read)
                    copied += read
                    if (total != null) onProgress((copied.toFloat() / total).coerceIn(0f, 1f))
                }
            }
        }
    }

    private companion object {
        const val SOURCE_NAME = "source"
        const val BUFFER_BYTES = 64 * 1024
    }
}
