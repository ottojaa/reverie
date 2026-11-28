package com.reverie.app.ui.screens.search

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import com.reverie.app.data.api.ApiJson
import com.reverie.app.data.api.SearchApi
import com.reverie.app.data.api.model.DocumentSearchResult
import com.reverie.app.data.api.model.SearchHit
import com.reverie.app.data.api.model.SearchResponse
import com.reverie.app.data.local.ReverieDatabase
import com.reverie.app.data.repository.SearchRepository
import io.ktor.client.HttpClient
import io.ktor.client.engine.mock.MockEngine
import io.ktor.client.engine.mock.MockRequestHandleScope
import io.ktor.client.engine.mock.respond
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.plugins.defaultRequest
import io.ktor.client.request.HttpRequestData
import io.ktor.client.request.HttpResponseData
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.headersOf
import io.ktor.http.takeFrom
import io.ktor.serialization.kotlinx.json.json
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.Dispatchers
import kotlinx.serialization.encodeToString
import org.robolectric.Shadows.shadowOf
import org.robolectric.shadows.ShadowNetworkCapabilities
import java.util.concurrent.CopyOnWriteArrayList

internal val TRAM = DocumentSearchResult(
    document_id = "tram", display_name = "Tram 28 in Lisbon", filename = "tram.pdf",
    uploaded_at = "2026-11-21T10:00:00.000Z", mime_type = "application/pdf", format = "pdf",
    has_text = false, size_bytes = 1,
)

private const val FACETS =
    """{"facets":{"categories":[{"name":"receipt","count":3}],"tags":[{"name":"lisbon-trip","count":1}]}}"""

/**
 * A server answering the search calls. Until told otherwise it knows neither `/search/read` nor
 * `/search/harder`, like a server from before them.
 */
internal class SearchServer {
    val requests = CopyOnWriteArrayList<HttpRequestData>()

    /** What every page of `/search` lists. */
    @Volatile var results: List<SearchHit> = listOf(TRAM)

    /** How many results `/search` says there are. */
    @Volatile var total = 1

    /** What `/search/read` answers, by the query asked about. */
    @Volatile var reads = emptyMap<String, String>()

    /** While set, a read waits for it before it is answered. */
    @Volatile var readGate: CompletableDeferred<Unit>? = null

    /** What `/search/harder` finds. */
    @Volatile var harderHits: List<SearchHit>? = null

    /** While set, `/search/harder` refuses with this status and error code. */
    @Volatile var harderRefusal: Pair<HttpStatusCode, String>? = null

    /** While set, a "Search harder" run waits for it before it is answered. */
    @Volatile var harderGate: CompletableDeferred<Unit>? = null

    private val client = HttpClient(MockEngine { answer(it) }) {
        expectSuccess = false
        install(ContentNegotiation) { json(ApiJson) }
        defaultRequest { url.takeFrom("http://localhost/") }
    }

    fun repository(database: ReverieDatabase) =
        SearchRepository(SearchApi(client), database.searchHistoryDao(), Dispatchers.Unconfined)

    fun asked(path: String): List<HttpRequestData> = requests.filter { it.url.encodedPath == path }

    private suspend fun MockRequestHandleScope.answer(request: HttpRequestData): HttpResponseData {
        requests += request
        return when (request.url.encodedPath) {
            "/search" -> reply(toResponse(total, results))
            "/search/facets" -> reply(FACETS)
            "/search/read" -> replyRead(request.url.parameters["q"])
            "/search/harder" -> replyHarder()
            else -> refuse(HttpStatusCode.NotFound, "NOT_FOUND")
        }
    }

    private suspend fun MockRequestHandleScope.replyRead(query: String?): HttpResponseData {
        readGate?.await()
        val read = reads[query] ?: return refuse(HttpStatusCode.NotFound, "NOT_FOUND")
        return reply("""{"q":${ApiJson.encodeToString(read)}}""")
    }

    private suspend fun MockRequestHandleScope.replyHarder(): HttpResponseData {
        harderGate?.await()
        harderRefusal?.let { (status, code) -> return refuse(status, code) }
        val hits = harderHits ?: return refuse(HttpStatusCode.NotFound, "NOT_FOUND")
        return reply(toResponse(hits.size, hits))
    }

    private fun toResponse(total: Int, hits: List<SearchHit>): String =
        ApiJson.encodeToString(SearchResponse.serializer(), SearchResponse(total, hits, timing_ms = 1.0))

    private fun MockRequestHandleScope.refuse(status: HttpStatusCode, code: String) =
        reply("""{"statusCode":${status.value},"error":"$code","message":"Refused"}""", status)

    private fun MockRequestHandleScope.reply(body: String, status: HttpStatusCode = HttpStatusCode.OK) =
        respond(body, status, headersOf(HttpHeaders.ContentType, "application/json"))
}

/** A phone with a connection, without which a search without a query only says it needs one. */
internal fun connectPhone(context: Context) {
    val network = context.getSystemService(ConnectivityManager::class.java)
    val capabilities = ShadowNetworkCapabilities.newInstance()
    shadowOf(capabilities).addCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    shadowOf(network).setNetworkCapabilities(network.activeNetwork, capabilities)
}
