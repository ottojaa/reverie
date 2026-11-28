package com.reverie.app.ui.screens.search

import com.reverie.app.data.api.model.DocumentSearchResult
import com.reverie.app.data.api.model.SearchHit
import com.reverie.app.data.api.model.SortBy
import com.reverie.app.util.dateBucket

/** One row of the results list: a hit, or the date header over the hits that follow it. */
sealed interface ResultEntry {
    val key: String

    data class Header(val label: String, override val key: String) : ResultEntry

    data class Hit(val hit: SearchHit) : ResultEntry {
        override val key: String get() = hit.dedupeKey
    }
}

/**
 * The list of [results] in [order]. A date order puts a header over each run of hits from the same stretch
 * of time, by the date it orders on; hits with no document date sit under "No date", where the server
 * sorts them last.
 */
fun toResultEntries(results: List<SearchHit>, order: SortBy): List<ResultEntry> {
    if (order != SortBy.DATE && order != SortBy.UPLOADED) return results.map(ResultEntry::Hit)

    var lastLabel: String? = null

    return results.flatMap { hit ->
        val entry = ResultEntry.Hit(hit)
        // A folder has neither date, so it goes under whatever header is above it.
        val label = (hit as? DocumentSearchResult)?.let { bucketOf(it, order) }
        if (label == null || label == lastLabel) return@flatMap listOf(entry)

        lastLabel = label
        // A label can come round again (every future date reads "This week"), so the key names its first hit too.
        listOf(ResultEntry.Header(label, "bucket-$label-${entry.key}"), entry)
    }
}

private fun bucketOf(hit: DocumentSearchResult, order: SortBy): String {
    if (order == SortBy.UPLOADED) return dateBucket(hit.uploaded_at)

    return hit.extracted_date?.let(::dateBucket) ?: "No date"
}
