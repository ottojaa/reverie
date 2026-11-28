package com.reverie.app.ui.screens.search

import com.reverie.app.data.api.model.CollectionSearchResult
import com.reverie.app.data.api.model.SearchHit
import com.reverie.app.data.api.model.SortBy
import org.junit.Assert.assertEquals
import org.junit.Test
import java.time.LocalDate

/** The date headers over search results. */
class ResultEntriesTest {
    private val today = LocalDate.now()

    private fun hit(id: String, documentDate: LocalDate?, uploaded: LocalDate = today) = TRAM.copy(
        document_id = id,
        extracted_date = documentDate?.toString(),
        uploaded_at = "${uploaded}T12:00:00.000Z",
    )

    /** The list as text: a header by its label, a hit by its id. */
    private fun listed(results: List<SearchHit>, order: SortBy): List<String> =
        toResultEntries(results, order).map { entry ->
            when (entry) {
                is ResultEntry.Header -> "# ${entry.label}"
                is ResultEntry.Hit -> entry.hit.dedupeKey
            }
        }

    @Test fun `undated documents sit under one No date header at the end`() {
        val results = listOf(hit("now", today), hit("old", LocalDate.of(2019, 3, 4)), hit("a", null), hit("b", null))

        assertEquals(
            listOf("# Today", "doc:now", "# 2019", "doc:old", "# No date", "doc:a", "doc:b"),
            listed(results, SortBy.DATE),
        )
    }

    @Test fun `a document without a date is not placed by when it was uploaded`() {
        assertEquals(listOf("# No date", "doc:a"), listed(listOf(hit("a", null, uploaded = today)), SortBy.DATE))
    }

    @Test fun `a header that comes round again has a key of its own`() {
        val results = listOf(
            hit("future", today.plusYears(1)),
            hit("now", today),
            hit("recent", today.minusDays(3)),
        )

        val entries = toResultEntries(results, SortBy.DATE)

        assertEquals(
            listOf("# This week", "doc:future", "# Today", "doc:now", "# This week", "doc:recent"),
            listed(results, SortBy.DATE),
        )
        assertEquals(entries.size, entries.map { it.key }.toSet().size)
    }

    @Test fun `an upload order goes by the upload date`() {
        val results = listOf(hit("a", null), hit("b", LocalDate.of(2001, 1, 1), uploaded = LocalDate.of(2019, 3, 4)))

        assertEquals(listOf("# Today", "doc:a", "# 2019", "doc:b"), listed(results, SortBy.UPLOADED))
    }

    @Test fun `a folder takes no header of its own`() {
        val folder = CollectionSearchResult(id = "alfama", name = "Alfama", path = "/Alfama")

        assertEquals(
            listOf("col:alfama", "# Today", "doc:now", "col:alfama"),
            listed(listOf(folder, hit("now", today), folder), SortBy.DATE),
        )
    }

    @Test fun `other orders have no headers`() {
        val results = listOf(hit("now", today), hit("a", null))

        listOf(SortBy.RELEVANCE, SortBy.FILENAME, SortBy.SIZE).forEach { order ->
            assertEquals(listOf("doc:now", "doc:a"), listed(results, order))
        }
    }
}
