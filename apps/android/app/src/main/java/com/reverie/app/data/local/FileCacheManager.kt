package com.reverie.app.data.local

import android.content.Context
import com.reverie.app.data.api.DocumentsApi
import com.reverie.app.data.api.ReverieApiException
import com.reverie.app.data.api.ServerUrlProvider
import com.reverie.app.data.api.throwIfError
import com.reverie.app.data.local.dao.CachedFileDao
import com.reverie.app.data.local.dao.DocumentDao
import com.reverie.app.data.local.entity.CachedFileEntity
import com.reverie.app.data.settings.SettingsRepository
import com.reverie.app.di.IoDispatcher
import dagger.hilt.android.qualifiers.ApplicationContext
import io.ktor.client.HttpClient
import io.ktor.client.request.get
import io.ktor.client.statement.bodyAsChannel
import io.ktor.http.contentLength
import io.ktor.utils.io.jvm.javaio.toInputStream
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.withContext
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import javax.inject.Inject
import javax.inject.Singleton

/**
 * LRU cache of original files streamed to disk, backing the PDF viewer and offline reads.
 * Files larger than [MAX_CACHEABLE_BYTES] are streamed straight through rather than cached
 * (videos play via ExoPlayer against the signed URL and never come through here).
 * Originals of private documents bypass the LRU index and go to [privateDir] instead.
 */
@Singleton
class FileCacheManager @Inject constructor(
    @ApplicationContext context: Context,
    private val client: HttpClient,
    private val serverUrlProvider: ServerUrlProvider,
    private val documentsApi: DocumentsApi,
    private val cachedFileDao: CachedFileDao,
    private val documentDao: DocumentDao,
    private val settingsRepository: SettingsRepository,
    @IoDispatcher private val io: CoroutineDispatcher,
) {
    private val dir = File(context.cacheDir, "originals").apply { mkdirs() }

    // Originals of private-folder documents. The PDF/image viewers need a real File, so these do
    // touch disk, but only transiently: never indexed in [cachedFileDao] (so never reused as a
    // cache hit), wiped at process start (the init below), on logout and when the viewer closes.
    // This is the one place private document bytes exist on disk.
    private val privateDir = File(context.cacheDir, "private-originals").apply {
        deleteRecursively()
        mkdirs()
    }

    /**
     * Return the original file, downloading it unless the cached copy is of the document's current file. A copy
     * is current when the hash it was downloaded for equals the document's `file_hash`, so an edit, a revert or a
     * replaced file stops the old bytes being served. A copy cached before hashes were kept has no hash: it is
     * downloaded again, but still served when the server cannot be reached. [onProgress] receives the download
     * fraction (0f‥1f) on each whole-percent change while streaming — only when a download happens, and only when
     * the server sends a Content-Length so a real fraction is known; otherwise the load stays indeterminate.
     */
    suspend fun getOrFetch(documentId: String, onProgress: ((Float) -> Unit)? = null): File = withContext(io) {
        val cached = cachedFileDao.get(documentId)?.takeIf { File(dir, it.relativePath).exists() }
        val knownHash = documentDao.fileHashOf(documentId).orEmpty()
        if (cached != null && cached.fileHash.isNotEmpty() && cached.fileHash == knownHash) {
            cachedFileDao.touch(documentId, now())
            return@withContext File(dir, cached.relativePath)
        }

        val document = try {
            documentsApi.get(documentId)
        } catch (e: ReverieApiException.Network) {
            if (cached == null || cached.fileHash.isNotEmpty()) throw e
            return@withContext File(dir, cached.relativePath)
        }
        if (cached != null && cached.fileHash.isNotEmpty() && cached.fileHash == document.file_hash) {
            cachedFileDao.touch(documentId, now())
            return@withContext File(dir, cached.relativePath)
        }

        val fileUrl = document.file_url ?: error("Document has no file URL: $documentId")
        val absolute = if (fileUrl.startsWith("http")) fileUrl
        else serverUrlProvider.current().removeSuffix("/") + fileUrl

        val isPrivate = document.is_private
        val target = File(if (isPrivate) privateDir else dir, documentId)
        // Download beside the target and move it over, so a viewer still reading the old copy never sees half a file.
        val partial = File(target.parentFile, "$documentId.part")
        val response = client.get(absolute)
        response.throwIfError()
        val total = response.contentLength()
        response.bodyAsChannel().toInputStream().use { input ->
            partial.outputStream().use { output -> copyReporting(input, output, total, onProgress) }
        }
        check(partial.renameTo(target) || (target.delete() && partial.renameTo(target))) { "Could not store the download" }

        if (isPrivate) return@withContext target

        cachedFileDao.upsert(
            CachedFileEntity(
                documentId = documentId,
                relativePath = documentId,
                sizeBytes = target.length(),
                mimeType = document.mime_type,
                lastAccessedAt = now(),
                fileHash = document.file_hash,
            ),
        )
        evictIfNeeded()
        target
    }

    suspend fun clear() = withContext(io) {
        cachedFileDao.clear()
        dir.listFiles()?.forEach { it.delete() }
        clearPrivate()
    }

    /** Delete the transient private originals of [documentIds], or all of them when null. */
    fun clearPrivate(documentIds: Collection<String>? = null) {
        val files = privateDir.listFiles() ?: return
        files.filter { documentIds == null || it.name in documentIds }.forEach { it.delete() }
    }

    /** Remove [documentIds] from the LRU index and delete their cached files. */
    suspend fun evict(documentIds: Collection<String>) = withContext(io) {
        for (id in documentIds) {
            val entry = cachedFileDao.get(id) ?: continue
            File(dir, entry.relativePath).delete()
            cachedFileDao.delete(id)
        }
        clearPrivate(documentIds)
    }

    private suspend fun evictIfNeeded() {
        val cap = settingsRepository.settings.first().fileCacheCapBytes
        var total = cachedFileDao.totalBytes()
        if (total <= cap) return
        for (entry in cachedFileDao.allByAccessAsc()) {
            if (total <= cap) break
            File(dir, entry.relativePath).delete()
            cachedFileDao.delete(entry.documentId)
            total -= entry.sizeBytes
        }
    }

    private fun now() = System.currentTimeMillis()

    /**
     * Stream [input] to [output], reporting the download fraction to [onProgress] whenever the whole
     * percent advances (so a large file yields ≤100 UI updates, not one per buffer). Progress is
     * skipped when [total] is unknown/zero — the caller then shows an indeterminate bar.
     */
    private fun copyReporting(input: InputStream, output: OutputStream, total: Long?, onProgress: ((Float) -> Unit)?) {
        val buffer = ByteArray(COPY_BUFFER_BYTES)
        var copied = 0L
        var lastPercent = -1
        while (true) {
            val read = input.read(buffer)
            if (read < 0) break
            output.write(buffer, 0, read)
            copied += read
            if (onProgress == null || total == null || total <= 0L) continue
            val percent = (copied * 100 / total).toInt().coerceIn(0, 100)
            if (percent == lastPercent) continue
            lastPercent = percent
            onProgress(percent / 100f)
        }
    }

    private companion object {
        const val MAX_CACHEABLE_BYTES = 200L * 1024 * 1024
        const val COPY_BUFFER_BYTES = 64 * 1024
    }
}
