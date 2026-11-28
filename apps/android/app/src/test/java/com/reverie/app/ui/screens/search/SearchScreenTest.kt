package com.reverie.app.ui.screens.search

import com.reverie.app.data.api.model.CollectionSearchResult
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.onAllNodesWithContentDescription
import android.content.Context
import android.os.Looper
import androidx.activity.OnBackPressedDispatcher
import androidx.activity.compose.LocalOnBackPressedDispatcherOwner
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.SemanticsNodeInteraction
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsOn
import androidx.compose.ui.test.assertIsSelected
import androidx.compose.ui.test.getBoundsInRoot
import androidx.compose.ui.test.isToggleable
import androidx.compose.ui.test.assertTextContains
import androidx.compose.ui.test.hasSetTextAction
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.longClick
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performImeAction
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.performTextInput
import androidx.compose.ui.test.performTouchInput
import androidx.compose.ui.test.pressKey
import androidx.compose.ui.test.requestFocus
import androidx.lifecycle.SavedStateHandle
import androidx.lifecycle.viewModelScope
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.reverie.app.data.connectivity.ConnectivityMonitor
import com.reverie.app.data.local.ReverieDatabase
import com.reverie.app.domain.search.FilterKey
import com.reverie.app.ui.screens.destination.node
import com.reverie.app.ui.screens.favourites.FavouriteWorld
import com.reverie.app.ui.theme.ReverieTheme
import io.ktor.http.HttpStatusCode
import io.ktor.http.Url
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import java.time.Duration

/** The search screen over its real view model: what it asks the server for, and what it remembers. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class, qualifiers = "w400dp-h1200dp")
class SearchScreenTest {
    @get:Rule
    val compose = createComposeRule()

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
    private val database = Room.inMemoryDatabaseBuilder(context, ReverieDatabase::class.java).allowMainThreadQueries().build()
    private val world = FavouriteWorld()
    private val calls = mutableListOf<String>()
    private lateinit var viewModel: SearchViewModel
    private var back: OnBackPressedDispatcher? = null
    private val server = SearchServer()
    private val requests: List<Url> get() = server.requests.map { it.url }

    private val hit = TRAM
    private val searches = server.repository(database)

    @Before fun setUp() {
        connectPhone(context)
        world.tree = listOf(node("Portugal – 2025"))
        runBlocking { world.folders.refresh() }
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
        compose.setContent {
            back = LocalOnBackPressedDispatcherOwner.current?.onBackPressedDispatcher
            ReverieTheme {
                SearchScreen(
                    onBack = { calls += "back" },
                    onDocumentClick = { calls += "document:$it" },
                    onOpenFolder = { calls += "folder:$it" },
                    viewModel = viewModel,
                )
            }
        }
    }

    private fun openFolderSearch() = open("folder" to "Portugal – 2025")

    /** The view model's work, and its pause before searching, run on the main looper, which a test drives. */
    private fun await(condition: () -> Boolean) = compose.waitUntil(5_000) {
        shadowOf(Looper.getMainLooper()).idleFor(Duration.ofMillis(50))
        condition()
    }

    private fun awaitText(text: String) = await { compose.onAllNodes(hasText(text)).fetchSemanticsNodes().isNotEmpty() }

    private fun type(text: String) = compose.onNode(hasSetTextAction()).performTextInput(text)

    /** A click by its action: Robolectric drops some touches on a bottom sheet's window. */
    private fun pressInSheet(node: SemanticsNodeInteraction) = node.performSemanticsAction(SemanticsActions.OnClick)

    private val searched: List<Url> get() = requests.filter { it.encodedPath == "/search" }

    private val facetsAsked: List<Url> get() = requests.filter { it.encodedPath == "/search/facets" }

    /** The requests for a page after the first. */
    private val laterPages: List<Url> get() = searched.filter { it.parameters["offset"] != "0" }

    private fun recents(): List<String> = runBlocking { searches.observeRecent().first() }

    private fun search(query: String) {
        type(query)
        await { searched.lastOrNull()?.parameters?.get("q") == query }
        awaitText(hit.display_name)
    }

    @Test fun `a folder's search keeps to the folder until its chip is removed`() {
        openFolderSearch()
        awaitText("In Portugal – 2025")
        compose.onNodeWithText("In Portugal – 2025").assertIsDisplayed()
        compose.onNodeWithText("Search Portugal – 2025").assertIsDisplayed()

        search("lisbon")
        assertEquals("Portugal – 2025", searched.last().parameters["folder_id"])
        await { requests.any { it.encodedPath == "/search/facets" } }
        assertEquals("Portugal – 2025", requests.last { it.encodedPath == "/search/facets" }.parameters["folder_id"])

        compose.onNodeWithText("In Portugal – 2025").performClick()
        await { searched.size == 2 }

        assertNull(searched.last().parameters["folder_id"])
        assertEquals("lisbon", searched.last().parameters["q"])
        compose.onNodeWithText("In Portugal – 2025").assertDoesNotExist()
    }

    /** Searches a scope with a second page of results, removes the chip and checks [scoped] is sent no more. */
    private fun removingTheChipDrops(scoped: String, removeChip: () -> Unit) {
        server.total = 2
        // A photo search shows its results as tiles, so there is no name to wait for.
        type("lisbon")
        await { laterPages.isNotEmpty() && facetsAsked.isNotEmpty() }
        assertTrue((searched + facetsAsked).all { it.parameters[scoped] != null })
        val before = requests.size

        removeChip()
        fun since(path: String) = requests.drop(before).filter { it.encodedPath == path }
        await { since("/search/facets").isNotEmpty() && since("/search").any { it.parameters["offset"] != "0" } }

        val after = since("/search") + since("/search/facets")
        assertEquals(emptyList<String>(), after.mapNotNull { it.parameters[scoped] })
    }

    @Test fun `once a folder's chip is removed, facets and further pages are the whole library's`() {
        openFolderSearch()
        awaitText("In Portugal – 2025")

        removingTheChipDrops("folder_id") { compose.onNodeWithText("In Portugal – 2025").performClick() }
    }

    @Test fun `once a kind's chip is removed, facets and further pages are the whole library's`() {
        open("kind" to "image")
        awaitText("In Photos")

        removingTheChipDrops("kind") {
            compose.onNodeWithContentDescription("Search the whole library instead", useUnmergedTree = true).performClick()
        }
    }

    @Test fun `the row under the results looks for the same words in the whole library`() {
        openFolderSearch()
        search("lisbon")

        compose.onNodeWithText("Search “lisbon” in the whole library").performClick()
        await { searched.size == 2 }

        assertNull(searched.last().parameters["folder_id"])
        compose.onNodeWithText("Search “lisbon” in the whole library").assertDoesNotExist()
        assertEquals(emptyList<String>(), recents())
    }

    @Test fun `typing alone records nothing, and submitting records the search`() {
        open()
        search("lisbon")
        assertEquals(emptyList<String>(), recents())

        compose.onNode(hasSetTextAction()).performImeAction()

        await { recents() == listOf("lisbon") }
    }

    @OptIn(ExperimentalTestApi::class)
    @Test fun `a keyboard's Enter submits`() {
        open()
        search("lisbon")

        compose.onNode(hasSetTextAction()).requestFocus().performKeyInput { pressKey(Key.Enter) }

        await { recents() == listOf("lisbon") }
    }

    @Test fun `opening a result records the search`() {
        open()
        search("lisbon")

        compose.onNodeWithText(hit.display_name).performClick()

        await { recents() == listOf("lisbon") }
        assertEquals(listOf("document:tram"), calls)
    }

    @Test fun `opening a result records the search it answered, not what was typed since`() {
        open()
        search("lisbon")

        // Typed on, and a result tapped before the next search is on its way.
        type(" tr")
        compose.onNodeWithText(hit.display_name).performClick()

        await { recents().isNotEmpty() }
        assertEquals(listOf("lisbon"), recents())
    }

    @Test fun `a recent search brings back its filters and its words`() {
        runBlocking { searches.recordSearch("category:receipt lisbon") }
        open()
        awaitText("category:receipt lisbon")

        compose.onNodeWithText("category:receipt lisbon").performClick()
        await { searched.isNotEmpty() }

        assertEquals("category:receipt lisbon", searched.last().parameters["q"])
        compose.onNode(hasSetTextAction()).assertTextContains("lisbon")
    }

    // Recent searches show only while nothing is asked, so no tap on the screen replays one over other filters.
    @Test fun `replaying a search replaces the filters already there`() {
        open()
        compose.runOnUiThread {
            viewModel.toggleFilter(FilterKey.CATEGORY, "receipt")
            viewModel.setQuery("category:receipt lisbon")
        }

        await { searched.isNotEmpty() }

        assertEquals("category:receipt lisbon", searched.last().parameters["q"])
    }

    @Test fun `a space typed between two words stays`() {
        open()

        listOf("lisbon", " ", "beach").forEach(::type)

        compose.onNode(hasSetTextAction()).assertTextContains("lisbon beach")
        await { searched.lastOrNull()?.parameters?.get("q") == "lisbon beach" }
    }

    @Config(qualifiers = "w800dp-h1200dp")
    @Test fun `after the scope chip come Type, Date and More, and no other pill`() {
        openFolderSearch()
        awaitText("In Portugal – 2025")

        val lefts = listOf("In Portugal – 2025", "Type", "Date", "More").map { compose.onNodeWithText(it).getBoundsInRoot().left }

        assertEquals(lefts.sortedBy { it.value }, lefts)
        listOf("Folder", "Category", "Tags").forEach { compose.onNodeWithText(it).assertDoesNotExist() }
    }

    @Test fun `category and tags are chosen under More`() {
        open()
        compose.onNodeWithText("More").performClick()
        awaitText("Category")
        compose.onNodeWithText("Tags").assertIsDisplayed()

        pressInSheet(compose.onNodeWithText("Category"))
        awaitText("Receipt")
        pressInSheet(compose.onNodeWithText("Receipt"))

        await { searched.lastOrNull()?.parameters?.get("q") == "category:receipt" }
    }

    @Test fun `a search opened with a category and a tag shows them as chosen`() {
        open("q" to "category:receipt tag:lisbon-trip")
        awaitText("More: Receipt +1")
        compose.onNodeWithText("More: Receipt +1").assertIsSelected()

        compose.onNodeWithText("More: Receipt +1").performClick()
        awaitText("Lisbon-trip")
        pressInSheet(compose.onNodeWithText("Tags"))

        await { compose.onAllNodes(isToggleable()).fetchSemanticsNodes().isNotEmpty() }
        compose.onNode(isToggleable()).assertIsOn()
    }

    @Test fun `an older search's folder filter shows under More and can be removed`() {
        open("q" to "folder:work lisbon")
        awaitText("More: Work")

        compose.onNodeWithText("More: Work").performClick()
        pressInSheet(compose.onNodeWithContentDescription("Remove the folder filter"))

        await { searched.lastOrNull()?.parameters?.get("q") == "lisbon" }
    }

    @Test fun `the back button leaves the search`() {
        open()

        compose.onNodeWithContentDescription("Close search").performClick()

        assertEquals(listOf("back"), calls)
    }

    /** Search for the one result and hold it. */
    private fun searchAndHold() {
        open()
        search("lisbon")
        compose.onNodeWithText(hit.display_name).performTouchInput { longClick() }
        awaitText("1 selected")
    }

    @Test fun `a held result is selected, and Back ends the selection and stays`() {
        searchAndHold()

        compose.runOnIdle { back?.onBackPressed() }

        await { viewModel.selection.ids.value.isEmpty() }
        compose.onNodeWithText("1 selected").assertDoesNotExist()
        assertEquals(emptyList<String>(), calls)
    }

    @Test fun `while a result is selected a tap unselects it instead of opening it`() {
        searchAndHold()

        compose.onNodeWithText(hit.display_name).performClick()

        await { viewModel.selection.ids.value.isEmpty() }
        assertEquals(emptyList<String>(), calls)
    }

    @Test fun `another query ends the selection`() {
        searchAndHold()

        type(" tram")

        await { viewModel.selection.ids.value.isEmpty() }
    }

    @Test fun `moving a selected result to Trash asks first and then searches again`() {
        searchAndHold()

        compose.onNodeWithContentDescription("Move to Trash").performClick()
        awaitText("Move “tram.pdf” to Trash?")
        pressInSheet(compose.onNodeWithText("Move to Trash"))

        await { searched.size == 2 && viewModel.selection.ids.value.isEmpty() }
        assertTrue("""DELETE documents {"ids":["tram"]}""" in world.requests)
    }

    @Test fun `the keyboard's search key fills in the pills and leaves the field as typed`() {
        val read = """lisbon receipts type:receipt date:2026-10-01..2026-10-31 read:"type:receipt receipts" read:"date:2026-10-01..2026-10-31 lisbon""""
        server.reads = mapOf("lisbon receipts" to read)
        open()
        search("lisbon receipts")

        compose.onNode(hasSetTextAction()).performImeAction()
        awaitText("Type: Receipts")

        compose.onNodeWithText("Doc date: Oct 2026").assertIsSelected()
        compose.onAllNodesWithContentDescription("Read from your words", useUnmergedTree = true).assertCountEquals(2)
        compose.onNode(hasSetTextAction()).assertTextContains("lisbon receipts")
    }

    @Test fun `the date sheet opens on the document date and shows its value as chosen`() {
        open("q" to "date:2026-10-01..2026-10-31 lisbon")
        awaitText("Doc date: Oct 2026")

        compose.onNodeWithText("Doc date: Oct 2026").performClick()
        awaitText("Oct 2026")

        compose.onNodeWithText("Document date").assertIsSelected()
        compose.onNodeWithText("Oct 2026").assertIsSelected()
        pressInSheet(compose.onNodeWithText("Any"))
        await { searched.lastOrNull()?.parameters?.get("q") == "lisbon" }
        compose.onNodeWithText("Oct 2026").assertDoesNotExist()
    }

    @Test fun `a recent search read from words shows them, and brings back its read pills`() {
        val stored = "kuitit viime kuussa type:receipt date:2026-10-01..2026-10-31 " +
            """read:"type:receipt kuitit" read:"date:2026-10-01..2026-10-31 viime kuussa""""
        runBlocking { searches.recordSearch(stored) }
        open()

        awaitText("kuitit viime kuussa")
        compose.onNodeWithText("kuitit viime kuussa").performClick()
        await { searched.isNotEmpty() }

        assertEquals(stored, searched.last().parameters["q"])
        compose.onAllNodesWithContentDescription("Read from your words", useUnmergedTree = true).assertCountEquals(2)
    }

    @Test fun `a recent search of filters only shows them`() {
        runBlocking { searches.recordSearch("category:receipt tag:lisbon-trip") }
        open()

        awaitText("category:receipt tag:lisbon-trip")
    }

    @Test fun `the row under the results searches harder and shows what that found`() {
        server.harderHits = listOf(hit.copy(document_id = "ferry", display_name = "Ferry to Cacilhas"))
        open()
        search("lisbon")
        compose.onNodeWithText("Can't find it?").assertIsDisplayed()
        compose.onNodeWithText("Relevance", substring = true).assertIsDisplayed()

        compose.onNodeWithText("Search harder").performClick()
        awaitText("Ferry to Cacilhas")

        compose.onNodeWithText("✦ Search harder · 1 result").assertIsDisplayed()
        compose.onNodeWithText(hit.display_name).assertDoesNotExist()
        compose.onNodeWithText("Can't find it?").assertDoesNotExist()
        compose.onNodeWithText("Relevance", substring = true).assertDoesNotExist()
    }

    @Test fun `with no results the offer is there, and a server with no model says so`() {
        server.results = emptyList()
        server.total = 0
        server.harderRefusal = HttpStatusCode.ServiceUnavailable to "LLM_UNAVAILABLE"
        open()
        type("lisbon")
        awaitText("Can't find it?")

        compose.onNodeWithText("Search harder").performClick()
        awaitText("Search harder needs a language model, and none is set up on this server.")

        compose.onNodeWithText("No results").assertIsDisplayed()
        compose.onNodeWithText("Search harder").assertDoesNotExist()
    }

    @Test fun `an empty harder answer says so`() {
        server.results = emptyList()
        server.total = 0
        server.harderHits = emptyList()
        open()
        type("lisbon")
        awaitText("Can't find it?")

        compose.onNodeWithText("Search harder").performClick()

        awaitText("Search harder found nothing for “lisbon” either. Try describing it with other words.")
        compose.onNodeWithText("Can't find it?").assertDoesNotExist()
    }

    @Test fun `a folder among the results wears the folder badge`() {
        server.results = listOf(CollectionSearchResult(id = "alfama", name = "Alfama", path = "/Alfama"), hit)
        open()
        search("lisbon")

        compose.onAllNodesWithContentDescription("Folder", useUnmergedTree = true).assertCountEquals(1)
    }
}
