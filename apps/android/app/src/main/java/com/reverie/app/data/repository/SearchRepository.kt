package com.reverie.app.data.repository

import com.reverie.app.data.api.SearchApi
import com.reverie.app.data.api.model.QuickFilter
import com.reverie.app.data.api.model.SearchFacets
import com.reverie.app.data.api.model.SearchHarderRequest
import com.reverie.app.data.api.model.SearchResponse
import com.reverie.app.data.local.dao.SearchHistoryDao
import com.reverie.app.data.local.entity.SearchHistoryEntity
import com.reverie.app.di.IoDispatcher
import com.reverie.app.domain.search.SearchScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.withContext
import java.time.LocalDate
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class SearchRepository @Inject constructor(
    private val searchApi: SearchApi,
    private val searchHistoryDao: SearchHistoryDao,
    @IoDispatcher private val io: CoroutineDispatcher,
) {
    fun observeRecent(): Flow<List<String>> =
        searchHistoryDao.observeRecent().map { rows -> rows.map { it.query } }

    suspend fun search(
        q: String,
        scope: SearchScope,
        limit: Int,
        offset: Int,
        sortBy: String,
        sortOrder: String,
        includeFacets: Boolean,
    ): SearchResponse = withContext(io) {
        searchApi.search(q, limit, offset, sortBy, sortOrder, includeFacets, scope.folderId, scope.kind)
    }

    /**
     * A submitted search: has the server read the file type and date in [query] into filters, counting from the
     * phone's date, keeps the outcome among the recent searches, and returns it. Where the server cannot read it
     * (offline, say, or a server too old to), the outcome is [query] itself.
     */
    suspend fun submit(query: String): String {
        var searched = query
        try {
            searched = fetchReadQuery(query) ?: query
        } finally {
            // Leaving the screen while the server is still reading must not lose the search.
            withContext(NonCancellable) { recordSearch(searched) }
        }
        return searched
    }

    private suspend fun fetchReadQuery(query: String): String? = try {
        withContext(io) { searchApi.read(query, today()).q }
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        null
    }

    suspend fun searchHarder(q: String, scope: SearchScope): SearchResponse = withContext(io) {
        searchApi.searchHarder(SearchHarderRequest(q, scope.folderId, scope.kind?.wire, today()))
    }

    private fun today(): String = LocalDate.now().toString()

    suspend fun facets(q: String, scope: SearchScope): SearchFacets = withContext(io) {
        searchApi.facets(q, scope.folderId, scope.kind)
    }

    suspend fun suggest(type: String, q: String): List<String> = withContext(io) {
        runCatching { searchApi.suggest(type, q) }.getOrDefault(emptyList())
    }

    /** The ready-made searches that find something, with their counts. */
    suspend fun fetchQuickFilters(): List<QuickFilter> = withContext(io) { searchApi.quickFilters() }

    suspend fun recordSearch(query: String) = withContext(io) {
        val trimmed = query.trim()
        if (trimmed.isBlank()) return@withContext
        val count = (searchHistoryDao.useCountOf(trimmed) ?: 0) + 1
        searchHistoryDao.upsert(SearchHistoryEntity(trimmed, System.currentTimeMillis(), count))
    }

    suspend fun removeRecent(query: String) = withContext(io) { searchHistoryDao.delete(query) }
}
