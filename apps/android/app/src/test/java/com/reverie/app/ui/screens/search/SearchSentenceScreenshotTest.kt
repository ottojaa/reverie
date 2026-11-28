package com.reverie.app.ui.screens.search

import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import com.reverie.app.data.api.model.DocumentSearchResult
import com.reverie.app.data.api.model.SortBy
import com.reverie.app.ui.BLURHASHES
import com.reverie.app.ui.snapshotThemes
import org.junit.Rule
import org.junit.Test

private const val TYPED = "kuitit viime kuussa"

private const val READ =
    """kuitit viime kuussa type:receipt date:2026-10-01..2026-10-31 read:"type:receipt kuitit" read:"date:2026-10-01..2026-10-31 viime kuussa""""

/** Searching by a typed sentence, dark and light: reading it into filters, "Search harder", and a date order. */
class SearchSentenceScreenshotTest {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5)

    private fun receipt(index: Int, name: String, documentDate: String? = null) = DocumentSearchResult(
        document_id = "receipt$index", display_name = name, filename = "$name.pdf",
        uploaded_at = "2024-11-02T10:00:00.000Z", extracted_date = documentDate, mime_type = "application/pdf",
        format = "pdf", has_text = false, size_bytes = 180_000, folder_path = "/Household/Receipts and warranties",
        blurhash = BLURHASHES[index % BLURHASHES.size],
    )

    private val receipts = listOf(
        receipt(0, "K-Citymarket Sello – groceries and a replacement kettle"),
        receipt(1, "Verkkokauppa.com order 4471902 – USB-C dock"),
        receipt(2, "HSL season ticket, zones AB"),
    )

    private fun searched(query: String) = SearchUiState(
        query = query,
        freeText = TYPED,
        results = receipts,
        total = receipts.size,
    )

    private fun snapshot(name: String, state: SearchUiState) =
        paparazzi.snapshotThemes(name) { SearchBody(state, SearchActions()) }

    @Test fun typed() = snapshot("typed", searched(TYPED))

    @Test fun read() = snapshot("read", searched(READ))

    @Test fun harderWorking() = snapshot("harderWorking", searched(TYPED).copy(harder = HarderRun.Running))

    @Test fun harderResults() {
        val found = listOf(receipt(3, "Kauppakuitti – Prisma Itäkeskus"), receipt(1, "Verkkokauppa.com order 4471902 – USB-C dock"))

        snapshot("harderResults", searched(TYPED).withHarder(HarderRun.Answered(found)))
    }

    private val noModel = HarderRun.Failed(
        "Search harder needs a language model, and none is set up on this server.",
        isUnavailable = true,
    )

    @Test fun harderNoModel() = snapshot("harderNoModel", searched(TYPED).copy(harder = noModel))

    @Test fun harderFailed() {
        val failed = HarderRun.Failed("Search harder failed. Try again.", isUnavailable = false)

        snapshot("harderFailed", searched(TYPED).copy(harder = failed))
    }

    @Test fun noResults() = snapshot("noResults", searched(TYPED).copy(results = emptyList(), total = 0))

    /**
     * A search read from words, the same one with its read month changed since, words with and without a picked
     * filter, a long read one, and one of filters only.
     */
    @Test fun recents() {
        val monthChanged = """$TYPED type:receipt read:"type:receipt kuitit" """ +
            """read:"date:2026-10-01..2026-10-31 viime kuussa" date:2026-09-01..2026-09-30"""
        val long = "photos of the dog running on the beach at Yyteri in summer 2024 type:photo " +
            """date:2024-06-01..2024-08-31 read:"type:photo photos" read:"date:2024-06-01..2024-08-31 summer 2024""""
        val recents = listOf(
            READ, monthChanged, "lisbon", "lisbon type:photo", long,
            "category:receipt tag:household -has:text size:>10MB",
        )

        snapshot("recents", SearchUiState(recents = recents))
    }

    @Test fun dateOrder() {
        val dated = listOf(
            receipt(0, "K-Citymarket Sello – groceries and a replacement kettle", "2024-10-28"),
            receipt(1, "Verkkokauppa.com order 4471902 – USB-C dock", "2019-03-04"),
            receipt(2, "HSL season ticket, zones AB"),
            receipt(3, "Kauppakuitti – Prisma Itäkeskus"),
        )

        snapshot("dateOrder", searched(TYPED).copy(results = dated, total = dated.size, sortBy = SortBy.DATE))
    }
}
