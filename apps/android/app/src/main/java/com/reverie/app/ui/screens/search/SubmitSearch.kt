package com.reverie.app.ui.screens.search

import com.reverie.app.data.repository.SearchRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext

/**
 * What a submitted search does: has the server read the file type and date in [query] into filters, hands the
 * outcome to [apply], and keeps the search among the recent ones. Where the server cannot read it (offline,
 * say, or a server too old to), the outcome is [query] itself.
 */
internal suspend fun SearchRepository.submitSearch(query: String, apply: (String) -> Unit) {
    var searched = query
    try {
        searched = fetchReadQuery(query) ?: query
        apply(searched)
    } finally {
        // Leaving the screen while the server is still reading must not lose the search.
        withContext(NonCancellable) { recordSearch(searched) }
    }
}

private suspend fun SearchRepository.fetchReadQuery(query: String): String? = try {
    read(query)
} catch (e: CancellationException) {
    throw e
} catch (e: Exception) {
    null
}
