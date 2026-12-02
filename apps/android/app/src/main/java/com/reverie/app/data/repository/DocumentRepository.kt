package com.reverie.app.data.repository

import com.reverie.app.data.api.DocumentsApi
import com.reverie.app.data.api.model.ConflictStrategy
import com.reverie.app.data.api.model.DocumentDto
import com.reverie.app.data.api.model.DocumentFilter
import com.reverie.app.data.api.model.DocumentKind
import com.reverie.app.data.api.model.DocumentScope
import com.reverie.app.data.api.model.DocumentSort
import com.reverie.app.data.api.model.DocumentSummaryDto
import com.reverie.app.data.api.model.JobStatus
import com.reverie.app.data.api.model.Paginated
import com.reverie.app.data.local.dao.DocumentDao
import com.reverie.app.data.local.entity.DocumentEntity
import com.reverie.app.data.local.toDto
import com.reverie.app.data.local.PrivateDataPurger
import com.reverie.app.data.local.PrivateDocumentStore
import com.reverie.app.data.local.toCacheableEntities
import com.reverie.app.di.IoDispatcher
import com.reverie.app.editor.recipe.VideoTrimRecipe
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Deferred
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.async
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asSharedFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.withContext
import javax.inject.Inject
import javax.inject.Singleton

/** The most documents one delete request may name. */
private const val DELETE_REQUEST_LIMIT = 100

/** Most ids one delete statement takes (SQLite's variable limit is 999 on older Android). */
internal const val DELETE_CHUNK = 500

/** The signed URLs a video needs: the original, and its HLS master playlist when renditions exist. */
data class SignedUrls(val fileUrl: String, val hlsUrl: String?)

/**
 * One page of a refresh: the server total, how many rows we've loaded so far, the page's last row in
 * the server's order (null for an empty page) so a caller can tell how far down it has read, and the
 * ids of the page's rows.
 */
data class PageResult(val total: Int, val loaded: Int, val last: DocumentDto? = null, val ids: List<String> = emptyList()) {
    val hasMore: Boolean get() = loaded < total
}

/**
 * Stale-while-revalidate access to documents. Room is the display source of truth; the
 * network refreshes it. Signed file/thumbnail URLs are never persisted (see [toCacheableEntities]).
 *
 * Documents in private folders are the exception to "Room is the source of truth": they are kept
 * only in [privateStore] (process memory) and merged into the folder/document flows, so no
 * private metadata reaches disk.
 */
@Singleton
class DocumentRepository @Inject constructor(
    private val documentDao: DocumentDao,
    private val documentsApi: DocumentsApi,
    private val privateStore: PrivateDocumentStore,
    private val purger: PrivateDataPurger,
    @IoDispatcher private val io: CoroutineDispatcher,
) : ProcessingDocuments {
    // Signed file URLs are never persisted (Room strips them), so opening a document would normally
    // pay a fresh /documents/:id round-trip. Cache the last-seen URL in memory — app-scoped, so a tap
    // in the grid can warm it before the viewer's ViewModel even exists — harvested from EVERY fetch
    // (list pages included: the server signs a file_url per row anyway), and refreshed on every
    // re-fetch (which is when a rotated signature arrives). With the grid freshly listed, a video
    // open reaches ExoPlayer.prepare() with zero extra round-trips. Concurrent-safe: read/written
    // from IO coroutines.
    private val fileUrls = java.util.concurrent.ConcurrentHashMap<String, String>()

    // The HLS master URL signed alongside each cached file URL (same lifetime, same harvesting).
    // Absent when the document has no renditions (yet).
    private val hlsUrls = java.util.concurrent.ConcurrentHashMap<String, String>()

    // In-flight fileUrl fetches by id: the grid's tap-time prefetch and the viewer's compose-time
    // fetch race for the same URL — the loser awaits the winner's round-trip instead of issuing a
    // duplicate GET /documents/:id (which used to serialize the two and delay prepare() by a full
    // round-trip). Flights run in their own scope so a caller's cancellation (e.g. the viewer
    // leaving composition) doesn't kill the shared fetch.
    private val fileUrlFlights = java.util.concurrent.ConcurrentHashMap<String, Deferred<String?>>()
    private val flightScope = CoroutineScope(SupervisorJob() + io)

    // The last summary read for each scope. Memory only: figures that are not from the server right
    // now are not shown after a restart, and cached rows are never counted instead.
    private val summaries = MutableStateFlow<Map<DocumentScope, DocumentSummaryDto>>(emptyMap())

    private val contentChangesFlow = MutableSharedFlow<Unit>(extraBufferCapacity = 8)

    /**
     * Fires when documents were removed or added by this device, so every Browse screen that is still
     * on the back stack re-reads its totals, not only the screen the change was made on.
     */
    val contentChanges: SharedFlow<Unit> = contentChangesFlow.asSharedFlow()

    fun announceContentChanged() {
        contentChangesFlow.tryEmit(Unit)
    }

    private val deletedIdsFlow = MutableStateFlow<Set<String>>(emptySet())

    /** Documents deleted from this device in this process, for lists that were snapshotted before. */
    val deletedIds: StateFlow<Set<String>> = deletedIdsFlow.asStateFlow()

    /** The last summary [fetchSummary] read for [scope] in this process; null before the first one. */
    fun summary(scope: DocumentScope): Flow<DocumentSummaryDto?> = summaries.map { it[scope] }.distinctUntilChanged()

    /** Reads the summary of [scope] and keeps it for [summary]. Throws [com.reverie.app.data.api.ReverieApiException]. */
    suspend fun fetchSummary(scope: DocumentScope): DocumentSummaryDto = withContext(io) {
        documentsApi.summary(scope).also { fresh -> summaries.update { it + (scope to fresh) } }
    }

    /**
     * The cached documents of [scope], newest upload first. The library and the top level never hold
     * private documents; a folder also carries its in-memory private ones.
     */
    fun observeDocuments(scope: DocumentScope): Flow<List<DocumentDto>> {
        // Map entities→DTOs (allocations + JSON parsing) off the main thread; without this the grid's
        // combine/stateIn on viewModelScope (Main) re-maps the whole cached list on every Room write.
        val rows = when (scope) {
            DocumentScope.All -> documentDao.observeAll()
            DocumentScope.TopLevel -> documentDao.observeTopLevel()
            is DocumentScope.Folder -> documentDao.observeByFolder(scope.id)
        }
        val cached = rows.map { it.map(DocumentEntity::toDto) }
        if (scope !is DocumentScope.Folder) return cached.flowOn(io)
        return combine(cached, privateStore.observeFolder(scope.id)) { public, private ->
            if (private.isEmpty()) public else (public + private).sortedByDescending { it.created_at }
        }.flowOn(io)
    }

    /** Those of [ids] whose thumbnail job is not known here to have finished. */
    fun observeUnfinishedThumbnails(ids: Set<String>): Flow<Set<String>> {
        val finished = JobStatus.entries.filter { it.isTerminal }.map { it.name }
        val cachedFinished = documentDao.observeIdsWithThumbnailStatus(ids.toList(), finished)
        return combine(cachedFinished, privateStore.documents) { cached, private ->
            ids - cached.toSet() - ids.filter { private[it]?.thumbnail_status?.isTerminal == true }.toSet()
        }.distinctUntilChanged().flowOn(io)
    }

    fun observeDocument(id: String): Flow<DocumentDto?> {
        // distinctUntilChanged (entity-level) drops the re-map on every unrelated Room write to this
        // row (touchAccessed, the open-time fetch upsert); flowOn(io) keeps toDto's JSON parse off
        // the main thread, mirroring observeDocuments.
        val cached = documentDao.observeById(id).distinctUntilChanged().map { it?.toDto() }
        return combine(cached, privateStore.observe(id)) { row, private -> private ?: row }.flowOn(io)
    }

    /**
     * Route fetched documents to their store: public ones to Room, private ones to memory (and
     * purge any disk copy cached before the document became private).
     */
    private suspend fun absorb(items: List<DocumentDto>) {
        // Harvest the per-row signed URLs (see fileUrls above) before Room strips them, and before Room emits:
        // a screen that re-reads the URLs when the row changes (a trimmed video's new file hash) must find the
        // new ones already here.
        items.forEach { dto ->
            val fileUrl = dto.file_url ?: return@forEach
            fileUrls[dto.id] = fileUrl
            val hlsUrl = dto.hls_url
            if (hlsUrl != null) hlsUrls[dto.id] = hlsUrl else hlsUrls.remove(dto.id)
        }
        val now = System.currentTimeMillis()
        documentDao.upsertAll(withKnownPhotoFacts(items.toCacheableEntities(now)))
        val (private, public) = items.partition { it.is_private }
        privateStore.putAll(private)
        // A document that left its private folder (now public) must stop being served from memory.
        privateStore.remove(public.map { it.id })
        purger.purgeCachedCopies(private.map { it.id })
    }

    /**
     * A response that carries no date taken or city (a rename or a search hit) must not wipe the ones the
     * lists show and the Photos and Videos tabs order by: a row without one keeps the cached value.
     */
    private suspend fun withKnownPhotoFacts(entities: List<DocumentEntity>): List<DocumentEntity> {
        val missing = entities.filter { it.takenAt == null || it.city == null }.map { it.id }
        if (missing.isEmpty()) return entities
        val known = documentDao.photoFactsOf(missing).associateBy { it.id }
        if (known.isEmpty()) return entities
        return entities.map { entity ->
            val facts = known[entity.id] ?: return@map entity
            entity.copy(takenAt = entity.takenAt ?: facts.takenAt, city = entity.city ?: facts.city)
        }
    }

    /**
     * Fetch one page of [scope]'s documents of [filter]'s kinds, in [sort]'s order, into the cache;
     * [preview] asks for the order covers are picked in. Throws [com.reverie.app.data.api.ReverieApiException].
     */
    suspend fun refresh(
        scope: DocumentScope,
        limit: Int,
        offset: Int,
        filter: DocumentFilter = DocumentFilter.ALL,
        preview: Boolean = false,
        sort: DocumentSort = DocumentSort.NEWEST,
    ): PageResult = withContext(io) {
        val page = documentsApi.list(limit, offset, scope, filter, preview = preview, sort = sort)
        absorb(page.items)

        // If a single page covered a whole folder or the whole top level, drop rows the server no longer
        // returns. The library is left to the caller that reads all of it.
        val isWhole = offset == 0 && page.items.size >= page.total
        if (isWhole && scope != DocumentScope.All) dropStale(scope, filter, page.items.map { it.id }.toSet())
        PageResult(total = page.total, loaded = offset + page.items.size, last = page.items.lastOrNull(), ids = page.items.map { it.id })
    }

    /**
     * Once the whole of a listing has been read, drop the cached rows in it that the server did not
     * return ([keep]). Rows of kinds [filter] leaves out are untouched, since the listing says nothing
     * about them.
     */
    suspend fun dropStale(scope: DocumentScope, filter: DocumentFilter, keep: Set<String>) = withContext(io) {
        val cached = when (scope) {
            DocumentScope.All -> documentDao.allMimeTypes()
            DocumentScope.TopLevel -> documentDao.mimeTypesAtTopLevel()
            is DocumentScope.Folder -> documentDao.mimeTypesInFolder(scope.id)
        }
        val stale = cached.filter { it.id !in keep && filter.holds(DocumentKind.of(it.mimeType)) }.map { it.id }
        // Chunked: SQLite caps the variables of one statement, and a library can hold more rows than that.
        stale.chunked(DELETE_CHUNK).forEach { documentDao.deleteByIds(it) }
        if (scope is DocumentScope.Folder) privateStore.removeInFolderNotIn(scope.id, keep, filter)
    }

    /**
     * One page of the library's still-processing documents (newest first), cached like any list
     * page so the grid and the processing sheet see their current statuses. `total` is the number
     * of processing documents in the whole library.
     */
    override suspend fun fetchProcessing(limit: Int, offset: Int): Paginated<DocumentDto> = withContext(io) {
        val page = documentsApi.list(limit = limit, offset = offset, processing = true)
        absorb(page.items)
        page
    }

    /** Fetch + cache a single document detail (includes photo/LLM metadata). */
    override suspend fun fetchDocument(id: String): DocumentDto = withContext(io) {
        val dto = documentsApi.get(id)
        // Also refreshes the in-memory signed URL — this is where a rotated signature lands.
        absorb(listOf(dto))
        dto
    }

    /**
     * The signed file URL for [id]: the cached one if we've fetched it this session, else a fresh
     * (single-flight) fetch. Returned raw (server-relative or absolute) — callers resolve it
     * against the server base.
     */
    suspend fun fileUrl(id: String): String? {
        fileUrls[id]?.let { return it }
        val flight = fileUrlFlights.computeIfAbsent(id) {
            flightScope.async { runCatching { fetchDocument(id) }.getOrNull()?.file_url }
        }
        return try {
            flight.await()
        } finally {
            fileUrlFlights.remove(id, flight)
        }
    }

    /** [fileUrl] and the HLS master URL signed with it, as one pair so a viewer never starts on the original and then switches. */
    suspend fun signedUrls(id: String): SignedUrls? {
        val fileUrl = fileUrl(id) ?: return null
        return SignedUrls(fileUrl, hlsUrls[id])
    }

    /** Fetch the document again for fresh signatures: the cached ones expire while a video plays or sits paused. */
    suspend fun refreshSignedUrls(id: String): SignedUrls? {
        val dto = runCatching { fetchDocument(id) }.getOrNull() ?: return null
        val fileUrl = dto.file_url ?: return null
        return SignedUrls(fileUrl, dto.hls_url)
    }

    suspend fun delete(ids: List<String>) = withContext(io) {
        ids.chunked(DELETE_REQUEST_LIMIT).forEach { deleteBatch(it) }
    }

    private suspend fun deleteBatch(ids: List<String>) {
        documentsApi.deleteBatch(ids)
        documentDao.deleteByIds(ids)
        privateStore.remove(ids)
        ids.forEach {
            fileUrls.remove(it)
            hlsUrls.remove(it)
        }
        deletedIdsFlow.update { it + ids }
        announceContentChanged()
    }

    /** Documents brought back from the trash: they are no longer deleted, and every list reads again. */
    fun announceRestored(ids: List<String>) {
        deletedIdsFlow.update { it - ids.toSet() }
        announceContentChanged()
    }

    suspend fun rename(id: String, filename: String): DocumentDto = withContext(io) {
        val dto = documentsApi.rename(id, filename)
        absorb(listOf(dto))
        dto
    }

    /**
     * The server's answer to a saved edit or a revert, written to Room and the signed-URL cache. The grid, the
     * viewer and any open screen read the document from Room, so they show the new picture (its new `file_hash`
     * is also what their thumbnail requests and the cached original are keyed by) without being refreshed.
     */
    suspend fun absorbEdited(dto: DocumentDto) = withContext(io) {
        // Empty is a row from before hashes were kept; null is no row at all.
        val before = documentDao.fileHashOf(dto.id).orEmpty()
        absorb(listOf(dto))
        if (before.isNotEmpty() && before != dto.file_hash) purger.forgetThumbnailVersion(dto.id, before)
        announceContentChanged()
    }

    /** Reads [id] again after a server-side edit (a video trim) ended, and shows the result everywhere. */
    suspend fun fetchEditedDocument(id: String) = withContext(io) {
        absorbEdited(documentsApi.get(id))
    }

    /**
     * Asks the server to cut [recipe] out of the video; returns the job's id. Throws [VideoChangedException] when the
     * video is no longer the file [baseFileHash] names, or a trim is already running.
     */
    suspend fun saveVideoTrim(id: String, recipe: VideoTrimRecipe, baseFileHash: String, asCopy: Boolean): String = withContext(io) {
        documentsApi.saveVideoTrim(id, recipe, baseFileHash, asCopy)
    }

    /** The server's strip of [count] frames of the video as one JPEG; [version] pins it to the original it was cut from. */
    suspend fun fetchFilmstrip(id: String, count: Int, version: String): ByteArray = withContext(io) {
        documentsApi.filmstrip(id, count, version)
    }

    /** Brings back the original of an edited photo or video. Throws what [DocumentsApi.revertEdit] throws. */
    suspend fun revertEdit(id: String): DocumentDto = withContext(io) {
        documentsApi.revertEdit(id).also { absorbEdited(it) }
    }

    /** Which of [filenames] are already taken in [folderId] (null: at the top level). */
    suspend fun takenNames(folderId: String?, filenames: List<String>): List<String> = withContext(io) {
        documentsApi.checkDuplicates(folderId, filenames).duplicates
    }

    /** Moves documents into [folderId], or to the top level when it is null. */
    suspend fun move(ids: List<String>, folderId: String?, conflict: ConflictStrategy? = null) = withContext(io) {
        documentsApi.move(ids, folderId, conflict)
        // The destination may be private (or the source was): drop every local copy and let the
        // next folder refresh re-route each document to the right store.
        purger.forgetMoved(ids)
        announceContentChanged()
    }

    suspend fun touchAccessed(id: String) = withContext(io) {
        documentDao.touchLastAccessed(id, System.currentTimeMillis())
    }

    suspend fun retryOcr(id: String) = withContext(io) { documentsApi.retryOcr(id) }

    suspend fun reprocessLlm(id: String) = withContext(io) { documentsApi.reprocessLlm(id) }

    suspend fun ocrResult(id: String) = withContext(io) { documentsApi.ocrResult(id) }
}
