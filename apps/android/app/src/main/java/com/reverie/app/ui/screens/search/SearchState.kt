package com.reverie.app.ui.screens.search

import androidx.lifecycle.SavedStateHandle
import com.reverie.app.data.api.model.CollectionSearchResult
import com.reverie.app.data.api.model.DocumentKind
import com.reverie.app.data.api.model.DocumentSearchResult
import com.reverie.app.data.api.model.FolderWithChildren
import com.reverie.app.data.api.model.QuickFilter
import com.reverie.app.data.api.model.SearchFacets
import com.reverie.app.data.api.model.SearchHit
import com.reverie.app.data.api.model.SortBy
import com.reverie.app.data.api.model.SortOrder
import com.reverie.app.domain.CachedFolders
import com.reverie.app.domain.search.FilterKey
import com.reverie.app.domain.search.SearchScope
import com.reverie.app.domain.search.getFilterTokens
import com.reverie.app.domain.search.getFreeText
import com.reverie.app.domain.search.getReadKeys
import com.reverie.app.domain.search.toSearchedTokens
import com.reverie.app.domain.search.tokenizeQuery
import com.reverie.app.ui.screens.browse.FeedSource
import com.reverie.app.ui.screens.manage.Picked
import com.reverie.app.ui.screens.manage.PickedDocument
import java.util.Locale

enum class ViewMode { LIST, GRID }

/** One search as it is sent: a query looked for in a scope. */
data class SearchAsk(val query: String = "", val scope: SearchScope = SearchScope.Library)

/** The search the screen was opened with: a query, in a folder, among one kind of file or in the whole library. */
internal fun toOpeningAsk(savedState: SavedStateHandle): SearchAsk {
    val folderId = savedState.get<String>("folder")
    val kind = DocumentKind.ofWire(savedState.get<String>("kind"))
    val scope = when {
        folderId != null -> SearchScope.Folder(folderId)
        kind != null -> SearchScope.Kind(kind)
        else -> SearchScope.Library
    }
    return SearchAsk(savedState.get<String>("q").orEmpty(), scope)
}

/**
 * What to search for, and what the search field last held. The query is rebuilt from its tokens, which loses
 * a space being typed, so the field's own text is kept beside it.
 */
internal data class SearchInput(val ask: SearchAsk, val typed: String = ask.query) {
    /** The field's text: as typed, unless the query now says something else. */
    val freeText: String
        get() {
            val said = getFreeText(tokenizeQuery(ask.query))
            return if (typed.words() == said.words()) typed else said
        }

    private fun String.words(): List<String> = split(Regex("\\s+")).filter { it.isNotEmpty() }
}

data class SearchUiState(
    val query: String = "",
    val freeText: String = "",
    val scope: SearchScope = SearchScope.Library,
    val folders: CachedFolders = CachedFolders(),
    val results: List<SearchHit> = emptyList(),
    val total: Int = 0,
    val facets: SearchFacets? = null,
    val quickFilters: List<QuickFilter> = emptyList(),
    val recents: List<String> = emptyList(),
    val sortBy: SortBy = SortBy.RELEVANCE,
    val sortOrder: SortOrder = SortOrder.DESC,
    val viewMode: ViewMode = ViewMode.LIST,
    val isLoading: Boolean = false,
    val isSearching: Boolean = false,
    val error: String? = null,
    val hasMore: Boolean = false,
    val isOffline: Boolean = false,
    /** Whether a submitted search is still being read, and so may yet rewrite this query. */
    val isReading: Boolean = false,
    val harder: HarderRun = HarderRun.Idle,
) {
    val hasQuery: Boolean get() = query.isNotBlank()

    /** Whether the results on show are a "Search harder" answer. */
    val isHarderAnswer: Boolean get() = harder is HarderRun.Answered

    /** Whether words are left to search for once those read into filters are taken out. */
    private val hasSearchedWords: Boolean
        get() = getFreeText(toSearchedTokens(tokenizeQuery(query))).isNotEmpty()

    /** Whether "Search harder" is offered under the plain results: after the last of them, or in place of none. */
    val canSearchHarder: Boolean
        get() = !isHarderAnswer && !isReading && !isSearching && !hasMore && !isOffline && error == null &&
            hasSearchedWords

    fun activeValues(key: FilterKey): List<String> =
        getFilterTokens(tokenizeQuery(query), key).map { it.value }

    /** The filters still holding what was read from the typed words. */
    val readKeys: Set<FilterKey> get() = getReadKeys(tokenizeQuery(query))

    /** The chosen values the More pill is labelled with. A folder filter only arrives with an older search. */
    val moreValues: List<String>
        get() = listOf(FilterKey.CATEGORY, FilterKey.TAG, FilterKey.FOLDER).flatMap(::activeValues)

    val isMoreActive: Boolean get() = moreValues.isNotEmpty() || hasValue(FilterKey.SIZE, FilterKey.HAS)

    val hasFilters: Boolean
        get() = isMoreActive || hasValue(FilterKey.TYPE, FilterKey.UPLOADED, FilterKey.DATE)

    private fun hasValue(vararg keys: FilterKey): Boolean = keys.any { activeValues(it).isNotEmpty() }

    private val scopeFolderName: String? get() = scope.folderId?.let { folders.byId[it]?.name }

    /** What the empty search field says it searches. */
    val placeholder: String
        get() = when (scope) {
            SearchScope.Library -> "Search your library"
            is SearchScope.Kind -> "Search ${FeedSource.of(scope.kind).title.lowercase(Locale.ROOT)}"
            is SearchScope.Folder -> "Search ${scopeFolderName ?: "this folder"}"
        }

    /** What the removable scope chip says; null when the whole library is searched. */
    val scopeLabel: String?
        get() = when (scope) {
            SearchScope.Library -> null
            is SearchScope.Kind -> "In ${FeedSource.of(scope.kind).title}"
            is SearchScope.Folder -> "In ${scopeFolderName ?: "this folder"}"
        }

    /** What to offer to look for in the whole library: the words typed, or the whole query when it is all filters. */
    val wholeLibraryOffer: String?
        get() = freeText.trim().ifEmpty { query }.takeIf { hasQuery && scope != SearchScope.Library }
}

/**
 * The page before anything has loaded. It already names the scope: a scope chip added a frame later would
 * land scrolled out of sight, ahead of the filter pills the row had settled on.
 */
internal fun openingState(input: SearchInput) = SearchUiState(
    query = input.ask.query,
    freeText = input.freeText,
    scope = input.ask.scope,
    isSearching = input.ask.query.isNotBlank(),
)

/** A "Search harder" answer takes the plain results' place: one page, with nothing more to load. */
internal fun SearchUiState.withHarder(run: HarderRun): SearchUiState {
    if (run !is HarderRun.Answered) return copy(harder = run)

    return copy(harder = run, results = run.results, total = run.results.size, hasMore = false)
}

internal data class SearchControl(
    val results: List<SearchHit> = emptyList(),
    val total: Int = 0,
    val facets: SearchFacets? = null,
    // The facets of everything in a scope, fetched once, so the filter sheets have options before a query.
    val baseFacets: Map<SearchScope, SearchFacets> = emptyMap(),
    // The search the current [results] answer; lets the UI tell "typing, results are stale" apart
    // from "searched, genuinely empty" so it never flashes "No results" during the debounce.
    val answered: SearchAsk? = null,
    // The query the [results] on show came from. Unlike [answered], a search that failed leaves it be.
    val resultsQuery: String = "",
    val quickFilters: List<QuickFilter> = emptyList(),
    val sortBy: SortBy = SortBy.RELEVANCE,
    val sortOrder: SortOrder = SortOrder.DESC,
    val userViewMode: ViewMode? = null,
    val offset: Int = 0,
    val isLoading: Boolean = false,
    // In-flight guard for pagination: unlike [isLoading] (offset-0 only), this serializes load-more
    // so concurrent scroll triggers can't refetch and re-append the same page.
    val isLoadingMore: Boolean = false,
    // The submitted queries the server is still reading, one entry for each read on its way.
    val reading: List<String> = emptyList(),
    val error: String? = null,
) {
    /** Ordered by [by]; choosing the order already in use turns it round. */
    fun sortedBy(by: SortBy): SearchControl {
        if (sortBy != by) return copy(sortBy = by, sortOrder = SortOrder.DESC)

        return copy(sortOrder = if (sortOrder == SortOrder.DESC) SortOrder.ASC else SortOrder.DESC)
    }
}

/** Stable identity for de-duping merged pages; must match the LazyColumn/LazyGrid item keys. */
internal val SearchHit.dedupeKey: String
    get() = when (this) {
        is DocumentSearchResult -> "doc:$document_id"
        is CollectionSearchResult -> "col:$id"
    }

/** Photos make better sense as a grid: a search narrowed to them, by its scope or its filters. */
internal fun defaultViewMode(ask: SearchAsk, folders: CachedFolders): ViewMode {
    val tokens = tokenizeQuery(ask.query)
    val filtered = getFilterTokens(tokens, FilterKey.TYPE) + getFilterTokens(tokens, FilterKey.CATEGORY)
    if (filtered.any { it.value.lowercase() in PHOTO_VALUES }) return ViewMode.GRID
    ask.scope.kind?.let { return if (it == DocumentKind.FILE) ViewMode.LIST else ViewMode.GRID }
    val held = ask.scope.folderId?.let { folders.byId[it]?.kind_counts } ?: return ViewMode.LIST
    return if (held.file == 0 && held.total > 0) ViewMode.GRID else ViewMode.LIST
}

private val PHOTO_VALUES = setOf("photo", "image", "screenshot", "graphic")

/** What [ids] picks out of the results on show. */
internal fun SearchUiState.picked(ids: Set<String>): Picked {
    if (ids.isEmpty()) return Picked()
    val documents = results.filterIsInstance<DocumentSearchResult>().filter { it.document_id in ids }
    val hits = results.filterIsInstance<CollectionSearchResult>().filter { it.id in ids }
    return Picked(
        documents = documents.map { PickedDocument(it.document_id, it.folder_id, it.filename) },
        folders = hits.map { folders.byId[it.id] ?: it.toFolder() },
    )
}

/** A folder hit the cached tree does not hold, with as much as the hit tells of it. */
internal fun CollectionSearchResult.toFolder() = FolderWithChildren(
    id = id, name = name, path = path, sort_order = 0, is_private = false, created_at = "", updated_at = "",
)
