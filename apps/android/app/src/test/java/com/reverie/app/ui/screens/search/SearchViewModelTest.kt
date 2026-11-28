package com.reverie.app.ui.screens.search

import android.content.Context
import android.os.Looper
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewModelScope
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.reverie.app.data.connectivity.ConnectivityMonitor
import com.reverie.app.data.local.ReverieDatabase
import com.reverie.app.data.repository.SearchRepository
import com.reverie.app.domain.search.FilterKey
import com.reverie.app.domain.search.getFreeText
import com.reverie.app.domain.search.toSearchedTokens
import com.reverie.app.domain.search.tokenizeQuery
import com.reverie.app.ui.screens.favourites.FavouriteWorld
import io.ktor.content.TextContent
import io.ktor.http.HttpStatusCode
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.time.Duration
import java.time.LocalDate

private const val TYPED = "kuitit viime kuussa"

private const val TYPE_MARKER = """read:"type:receipt kuitit""""

private const val DATE_MARKER = """read:"date:2026-10-01..2026-10-31 viime kuussa""""

/** [TYPED] as the server reads it. */
private const val READ = "$TYPED type:receipt date:2026-10-01..2026-10-31 $TYPE_MARKER $DATE_MARKER"

/** Searching by what is typed: reading it into filters on the search key, and "Search harder". */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class)
class SearchViewModelTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
    private val database = Room.inMemoryDatabaseBuilder(context, ReverieDatabase::class.java).allowMainThreadQueries().build()
    private val world = FavouriteWorld()
    private val server = SearchServer()
    private val searches: SearchRepository = server.repository(database)
    private lateinit var viewModel: SearchViewModel

    private val found = TRAM.copy(document_id = "ferry", display_name = "Ferry to Cacilhas")

    private val state: SearchUiState get() = viewModel.uiState.value

    @Before fun setUp() {
        connectPhone(context)
        // Opened here: a query opening it from another thread can deadlock with the close in tearDown.
        database.openHelper.writableDatabase
        server.reads = mapOf(TYPED to READ)
    }

    @After fun tearDown() {
        viewModel.viewModelScope.cancel()
        scope.cancel()
        database.close()
    }

    private fun open(vararg arguments: Pair<String, Any?>) {
        viewModel = SearchViewModel(
            searches, world.deps, ConnectivityMonitor(context, scope),
            SavedStateHandle(mapOf(*arguments)),
        )
        scope.launch { viewModel.uiState.collect { } }
    }

    /** The view model's work, and its pause before searching, run on the main looper, which a test drives. */
    private fun await(condition: () -> Boolean) {
        val deadline = System.currentTimeMillis() + 5_000
        while (true) {
            shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50))
            if (condition()) return
            check(System.currentTimeMillis() < deadline) { "Timed out waiting: $state" }
            Thread.sleep(5)
        }
    }

    /** Lets whatever is on its way arrive, before checking that it changed nothing. */
    private fun settle() = repeat(20) {
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50))
        Thread.sleep(5)
    }

    private fun searchedFor(query: String) =
        server.asked("/search").any { it.url.parameters["q"] == query } && !state.isSearching

    private fun type(text: String) {
        viewModel.setFreeText(text)
        await { state.query.startsWith(text) && searchedFor(state.query) }
    }

    private fun recents(): List<String> = runBlocking { searches.observeRecent().first() }

    private fun typeAndRead() {
        open()
        type(TYPED)
        viewModel.submit()
        await { state.query == READ && searchedFor(READ) }
    }

    private fun searchedWords(): String = getFreeText(toSearchedTokens(tokenizeQuery(state.query)))

    private fun harderBody(): JsonObject {
        val body = server.asked("/search/harder").single().body as TextContent
        return Json.parseToJsonElement(body.text).jsonObject
    }

    private fun JsonObject.text(name: String): String? = get(name)?.jsonPrimitive?.content

    private fun searchHarderAndAwaitAnswer() {
        server.harderHits = listOf(found)
        viewModel.searchHarder()
        await { state.isHarderAnswer }
    }

    @Test fun `typing reads nothing`() {
        open()

        type(TYPED)
        settle()

        assertEquals(emptyList<Any>(), server.asked("/search/read"))
        assertEquals(TYPED, state.query)
        assertEquals(emptySet<FilterKey>(), state.readKeys)
    }

    @Test fun `the search key reads the query into filters, keeps the typed text and records the search`() {
        typeAndRead()

        assertEquals(LocalDate.now().toString(), server.asked("/search/read").single().url.parameters["today"])
        assertEquals(TYPED, state.freeText)
        assertEquals(setOf(FilterKey.TYPE, FilterKey.DATE), state.readKeys)
        await { recents().isNotEmpty() }
        assertEquals(listOf(READ), recents())
    }

    @Test fun `a result opened while the read is under way leaves one recent, which brings the read filters back`() {
        val gate = CompletableDeferred<Unit>()
        server.readGate = gate
        open()
        type(TYPED)
        viewModel.submit()
        await { server.asked("/search/read").isNotEmpty() }
        viewModel.rememberOpened()
        await { recents() == listOf(TYPED) }

        gate.complete(Unit)
        await { state.query == READ }

        assertEquals(listOf(READ), recents())
        type("lisbon")
        viewModel.setQuery(recents().single())
        await { state.readKeys == setOf(FilterKey.TYPE, FilterKey.DATE) }
        assertEquals(TYPED, state.freeText)
    }

    @Test fun `a result opened before the read query's results arrive records no second recent`() {
        open()
        type(TYPED)
        viewModel.submit()
        await { state.query == READ }
        // The results on show are still those of the sentence as typed.
        assertTrue(state.isSearching)

        viewModel.rememberOpened()
        settle()

        assertEquals(listOf(READ), recents())
    }

    @Test fun `reading a sentence replaces the recent it left unread`() {
        open()
        type(TYPED)
        viewModel.rememberOpened()
        await { recents() == listOf(TYPED) }

        viewModel.submit()
        await { state.query == READ }

        assertEquals(listOf(READ), recents())
    }

    @Test fun `reading replaces the unread recent however its words were spaced`() {
        val spaced = TYPED.replace(" ", "  ")
        open()
        viewModel.setQuery(spaced)
        await { state.query == spaced && !state.isSearching }
        viewModel.rememberOpened()
        await { recents() == listOf(spaced) }

        viewModel.setQuery(TYPED)
        viewModel.submit()
        await { state.query == READ }

        assertEquals(listOf(READ), recents())
    }

    @Test fun `a read answered after more was typed is left alone`() {
        val gate = CompletableDeferred<Unit>()
        server.readGate = gate
        open()
        type(TYPED)
        viewModel.submit()
        await { server.asked("/search/read").isNotEmpty() }

        type("$TYPED kaupasta")
        gate.complete(Unit)

        await { recents().isNotEmpty() }
        assertEquals("$TYPED kaupasta", state.query)
        assertEquals(emptySet<FilterKey>(), state.readKeys)
        assertEquals(listOf(READ), recents())
    }

    @Test fun `a read that fails leaves the search as typed, silently`() {
        server.reads = emptyMap()
        open()
        type(TYPED)

        viewModel.submit()

        await { recents().isNotEmpty() }
        assertEquals(listOf(TYPED), recents())
        assertEquals(TYPED, state.query)
        assertNull(state.error)
    }

    @Test fun `leaving while the read is under way still records the search`() {
        server.readGate = CompletableDeferred()
        open()
        type(TYPED)
        viewModel.submit()
        await { server.asked("/search/read").isNotEmpty() }

        viewModel.viewModelScope.cancel()

        await { recents() == listOf(TYPED) }
    }

    @Test fun `Any on a read filter leaves its words searched, and they are not read again`() {
        typeAndRead()

        viewModel.replaceFilter(FilterKey.TYPE, null)

        val without = "$TYPED date:2026-10-01..2026-10-31 $TYPE_MARKER $DATE_MARKER"
        await { searchedFor(without) }
        assertEquals(setOf(FilterKey.DATE), state.readKeys)
        assertEquals("kuitit", searchedWords())
        viewModel.submit()
        await { server.asked("/search/read").size == 2 }
        // The marker goes along, which is how the server knows to leave these words be.
        assertEquals(without, server.asked("/search/read").last().url.parameters["q"])
    }

    @Test fun `another value picked on a read filter makes it a normal one`() {
        typeAndRead()

        viewModel.replaceFilter(FilterKey.DATE, "2024")

        await { state.readKeys == setOf(FilterKey.TYPE) }
        assertEquals(listOf("2024"), state.activeValues(FilterKey.DATE))
    }

    @Test fun `deleting the words a filter was read from drops it`() {
        typeAndRead()

        viewModel.setFreeText("viime kuussa")

        await { state.query == "viime kuussa date:2026-10-01..2026-10-31 $DATE_MARKER" }
        assertEquals(setOf(FilterKey.DATE), state.readKeys)
        assertEquals(emptyList<String>(), state.activeValues(FilterKey.TYPE))
    }

    @Test fun `clearing the filters keeps the read markers`() {
        typeAndRead()

        viewModel.clearFilters()

        await { state.query == "$TYPED $TYPE_MARKER $DATE_MARKER" }
        assertEquals(emptySet<FilterKey>(), state.readKeys)
    }

    @Test fun `search harder is offered once there is an answer and words to search`() {
        open()
        viewModel.setFreeText("lisbon")
        await { state.query == "lisbon" }
        assertFalse(state.canSearchHarder)

        await { state.canSearchHarder }
        viewModel.setQuery("type:photo")
        await { searchedFor("type:photo") }

        assertFalse(state.canSearchHarder)
    }

    @Test fun `search harder is not offered when every word was read into a filter`() {
        typeAndRead()

        assertEquals("", searchedWords())
        assertFalse(state.canSearchHarder)
    }

    @Test fun `search harder is offered only after the last page`() {
        server.total = 2
        open()

        type("lisbon")

        assertTrue(state.hasMore)
        assertFalse(state.canSearchHarder)
    }

    @Test fun `search harder waits for a read on its way, and is then offered for the read query`() {
        val typed = "$TYPED prisma"
        val read = "$typed type:receipt date:2026-10-01..2026-10-31 $TYPE_MARKER $DATE_MARKER"
        val gate = CompletableDeferred<Unit>()
        server.readGate = gate
        server.reads = mapOf(typed to read)
        server.harderHits = listOf(found)
        open()
        type(typed)
        assertTrue(state.canSearchHarder)

        viewModel.submit()
        viewModel.searchHarder()
        settle()

        assertEquals(emptyList<Any>(), server.asked("/search/harder"))
        assertEquals(HarderRun.Idle, state.harder)
        assertFalse(state.canSearchHarder)

        gate.complete(Unit)
        await { state.query == read && state.canSearchHarder }
        viewModel.searchHarder()
        await { state.isHarderAnswer }

        assertEquals(read, harderBody().text("q"))
    }

    @Test fun `only a read that may rewrite the query on show holds search harder back`() {
        val gate = CompletableDeferred<Unit>()
        server.readGate = gate
        server.reads = emptyMap()
        open()
        type("lisbon")
        viewModel.submit()
        await { server.asked("/search/read").isNotEmpty() }

        type("lisbon tram")
        assertTrue(state.canSearchHarder)

        // Back to what is being read: its answer would rewrite this.
        type("lisbon")
        assertFalse(state.canSearchHarder)

        // The read fails, which leaves the query as it is.
        gate.complete(Unit)
        await { state.canSearchHarder }
    }

    @Test fun `search harder stays hidden once it has answered, after the search key too`() {
        server.reads = mapOf("lisbon" to "lisbon")
        open()
        type("lisbon")
        searchHarderAndAwaitAnswer()
        assertFalse(state.canSearchHarder)

        viewModel.submit()
        await { recents().isNotEmpty() }
        settle()

        assertTrue(state.isHarderAnswer)
        assertFalse(state.canSearchHarder)
    }

    @Test fun `the search key during a harder run sends no read and keeps the run, and reads once it is over`() {
        val gate = CompletableDeferred<Unit>()
        server.harderGate = gate
        server.harderHits = listOf(found)
        open()
        type(TYPED)
        viewModel.searchHarder()
        await { server.asked("/search/harder").isNotEmpty() }

        viewModel.submit()
        settle()

        assertEquals(emptyList<Any>(), server.asked("/search/read"))
        assertEquals(TYPED, state.query)
        assertEquals(HarderRun.Running, state.harder)

        gate.complete(Unit)
        await { state.isHarderAnswer }
        viewModel.submit()

        await { state.query == READ }
        assertEquals(1, server.asked("/search/read").size)
    }

    @Test fun `search harder works on the whole query, and its answer takes the results' place`() {
        val gate = CompletableDeferred<Unit>()
        server.harderGate = gate
        server.harderHits = listOf(found)
        open()
        type("lisbon")
        viewModel.selection.toggle(TRAM.document_id)

        viewModel.searchHarder()
        await { state.harder == HarderRun.Running }
        viewModel.searchHarder()
        assertEquals(listOf(TRAM), state.results)

        gate.complete(Unit)
        await { state.isHarderAnswer }

        assertEquals(listOf(found), state.results)
        assertEquals(1, state.total)
        // One paid run per query.
        assertFalse(state.canSearchHarder)
        assertEquals(emptySet<String>(), viewModel.selection.ids.value)
        val body = harderBody()
        assertEquals("lisbon", body.text("q"))
        assertEquals(LocalDate.now().toString(), body.text("today"))
        assertEquals(setOf("q", "today"), body.keys)
    }

    @Test fun `a folder's search harder keeps to the folder`() {
        open("folder" to "work")
        type("lisbon")

        searchHarderAndAwaitAnswer()

        assertEquals("work", harderBody().text("folder_id"))
    }

    @Test fun `a kind's search harder keeps to the kind`() {
        open("kind" to "image")
        type("lisbon")

        searchHarderAndAwaitAnswer()

        assertEquals("image", harderBody().text("kind"))
    }

    @Test fun `a harder answer is not paged`() {
        server.total = 2
        open()
        type("lisbon")
        searchHarderAndAwaitAnswer()
        val before = server.asked("/search").size

        viewModel.loadMore()
        settle()

        assertEquals(before, server.asked("/search").size)
        assertFalse(state.hasMore)
    }

    /** Has an answer on show, makes [change], and expects the plain results back with no second run. */
    private fun assertDropsTheAnswer(change: () -> Unit) {
        type("lisbon")
        searchHarderAndAwaitAnswer()
        val before = server.asked("/search").size

        change()

        await { !state.isHarderAnswer && server.asked("/search").size > before && !state.isSearching }
        assertEquals(HarderRun.Idle, state.harder)
        assertEquals(listOf(TRAM), state.results)
        assertEquals(1, server.asked("/search/harder").size)
    }

    @Test fun `editing the query drops the answer`() {
        open()

        assertDropsTheAnswer { viewModel.setFreeText("lisbon tram") }
    }

    @Test fun `changing a filter drops the answer`() {
        open()

        assertDropsTheAnswer { viewModel.toggleFilter(FilterKey.CATEGORY, "receipt") }
    }

    @Test fun `removing the scope drops the answer`() {
        open("folder" to "work")

        assertDropsTheAnswer { viewModel.removeScope() }
    }

    @Test fun `a move or a delete drops the answer without running it again`() {
        open()

        assertDropsTheAnswer { world.documents.announceContentChanged() }
    }

    @Test fun `a run whose query was changed never lands`() {
        val gate = CompletableDeferred<Unit>()
        server.harderGate = gate
        server.harderHits = listOf(found)
        open()
        type("lisbon")
        viewModel.searchHarder()
        await { server.asked("/search/harder").isNotEmpty() }

        type("lisbon tram")
        gate.complete(Unit)
        settle()

        assertEquals(HarderRun.Idle, state.harder)
        assertEquals(listOf(TRAM), state.results)
    }

    @Test fun `a server with no model says so, and the results stay`() {
        server.harderRefusal = HttpStatusCode.ServiceUnavailable to "LLM_UNAVAILABLE"
        open()
        type("lisbon")

        viewModel.searchHarder()
        await { state.harder is HarderRun.Failed }

        val message = "Search harder needs a language model, and none is set up on this server."
        assertEquals(HarderRun.Failed(message, isUnavailable = true), state.harder)
        assertEquals(listOf(TRAM), state.results)
    }

    @Test fun `any other failure can be tried again`() {
        server.harderRefusal = HttpStatusCode.BadGateway to "LLM_FAILED"
        open()
        type("lisbon")
        viewModel.searchHarder()
        await { state.harder is HarderRun.Failed }
        assertEquals(HarderRun.Failed("Search harder failed. Try again.", isUnavailable = false), state.harder)
        assertTrue(state.canSearchHarder)

        server.harderRefusal = null
        searchHarderAndAwaitAnswer()

        assertEquals(listOf(found), state.results)
    }

    @Test fun `a server without search harder fails plainly, and the search stays`() {
        open()
        type("lisbon")

        viewModel.searchHarder()
        await { state.harder is HarderRun.Failed }

        assertEquals(HarderRun.Failed("Search harder failed. Try again.", isUnavailable = false), state.harder)
        assertEquals(listOf(TRAM), state.results)
        assertNull(state.error)
    }
}
