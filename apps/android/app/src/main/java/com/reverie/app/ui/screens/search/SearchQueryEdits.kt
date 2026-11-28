package com.reverie.app.ui.screens.search

import com.reverie.app.domain.search.FilterKey
import com.reverie.app.domain.search.addFilter
import com.reverie.app.domain.search.getFilterTokens
import com.reverie.app.domain.search.removeFilter
import com.reverie.app.domain.search.tokenizeQuery

/** What the "has text" filter asks of a file. */
enum class HasTextMode { ANY, HAS, NONE }

/** [query] with the filter added, or taken out where it is already there. */
internal fun toToggledQuery(query: String, key: FilterKey, value: String): String {
    val isThere = getFilterTokens(tokenizeQuery(query), key).any { it.value.equals(value, ignoreCase = true) }

    return if (isThere) removeFilter(query, key, value) else addFilter(query, key, value)
}

internal fun toHasTextMode(query: String): HasTextMode {
    val hasText = getFilterTokens(tokenizeQuery(query), FilterKey.HAS).filter { it.value.equals("text", ignoreCase = true) }

    return when {
        hasText.isEmpty() -> HasTextMode.ANY
        hasText.any { it.negated } -> HasTextMode.NONE
        else -> HasTextMode.HAS
    }
}

internal fun toHasTextQuery(query: String, mode: HasTextMode): String {
    val base = removeFilter(query, FilterKey.HAS, "text")

    return when (mode) {
        HasTextMode.ANY -> base
        HasTextMode.HAS -> addFilter(base, FilterKey.HAS, "text")
        HasTextMode.NONE -> addFilter(base, FilterKey.HAS, "text", negated = true)
    }
}
