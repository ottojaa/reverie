package com.reverie.app.data.api

import com.reverie.app.data.api.model.DocumentKind
import com.reverie.app.data.api.model.FacetsResponse
import com.reverie.app.data.api.model.QuickFilter
import com.reverie.app.data.api.model.ReadResponse
import com.reverie.app.data.api.model.SearchFacets
import com.reverie.app.data.api.model.SearchHarderRequest
import com.reverie.app.data.api.model.SearchHelp
import com.reverie.app.data.api.model.SearchResponse
import io.ktor.client.HttpClient
import io.ktor.client.request.HttpRequestBuilder
import io.ktor.client.request.get
import io.ktor.client.request.parameter
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.http.ContentType
import io.ktor.http.contentType
import javax.inject.Inject
import javax.inject.Singleton

@Singleton
class SearchApi @Inject constructor(
    private val client: HttpClient,
) {
    /**
     * Matches of [q] in the whole library, narrowed to [folderId] and everything beneath it, or to the
     * documents of one [kind].
     */
    suspend fun search(
        q: String,
        limit: Int,
        offset: Int,
        sortBy: String,
        sortOrder: String,
        includeFacets: Boolean,
        folderId: String? = null,
        kind: DocumentKind? = null,
    ): SearchResponse = client.get("search") {
        parameter("q", q)
        parameter("limit", limit)
        parameter("offset", offset)
        parameter("sort_by", sortBy)
        parameter("sort_order", sortOrder)
        parameter("include_facets", includeFacets)
        narrowedTo(folderId, kind)
    }.decode()

    /** [q] with the file type and date read from its words as filters; relative dates count from [today]. */
    suspend fun read(q: String, today: String): ReadResponse = client.get("search/read") {
        parameter("q", q)
        parameter("today", today)
    }.decode()

    /** A paid run: the server has a language model plan more searches from the words in the query. */
    suspend fun searchHarder(request: SearchHarderRequest): SearchResponse = client.post("search/harder") {
        contentType(ContentType.Application.Json)
        setBody(request)
    }.decode()

    suspend fun facets(q: String, folderId: String? = null, kind: DocumentKind? = null): SearchFacets =
        client.get("search/facets") {
            parameter("q", q)
            narrowedTo(folderId, kind)
        }.decode<FacetsResponse>().facets

    suspend fun suggest(type: String, q: String, limit: Int = 10): List<String> = client.get("search/suggest") {
        parameter("type", type)
        parameter("q", q)
        parameter("limit", limit)
    }.decode()

    suspend fun quickFilters(): List<QuickFilter> = client.get("search/quick-filters").decode()

    suspend fun help(): SearchHelp = client.get("search/help").decode()
}

private fun HttpRequestBuilder.narrowedTo(folderId: String?, kind: DocumentKind?) {
    folderId?.let { parameter("folder_id", it) }
    kind?.let { parameter("kind", it.wire) }
}
