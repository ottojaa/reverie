package com.reverie.app.domain.search

/**
 * Filters read from a typed sentence. The server adds an ordinary filter token and a marker saying which
 * words it came from (`type:receipt read:"type:receipt kuitit"`). The words stay in the query as free
 * text; the marker is what keeps them out of the searched text, and what lets a client tell the filter
 * apart from a picked one. Kotlin port of libs/shared/src/search/read-markers.ts.
 */

data class ReadMarker(
    /** The only filters read from words are TYPE and DATE. */
    val key: FilterKey,
    /** The filter value read from the words. */
    val value: String,
    val words: List<String>,
)

private val MARKER_VALUE = Regex("^(type|date):(\\S+)\\s+(\\S.*)$", RegexOption.DOT_MATCHES_ALL)

private val WORD_BREAK = Regex("\\s+")

/** The marker a token holds; null for every other token, a `read:` of another shape included (that is plain text). */
fun toReadMarker(token: QueryToken): ReadMarker? {
    if (token.type != TokenType.FILTER || token.key != "read" || token.negated) return null

    val (key, value, words) = MARKER_VALUE.find(token.value)?.destructured ?: return null
    val filterKey = FilterKey.fromKey(key) ?: return null

    return ReadMarker(filterKey, value, words.trim().split(WORD_BREAK))
}

/** A word typed as it is, neither quoted, negated nor a filter. */
private fun isPlainWord(token: QueryToken): Boolean = token.type == TokenType.TEXT && !token.negated

/**
 * The positions in `tokens` of the first place `words` appear in a row as plain words, ignoring case,
 * skipping the positions already `taken`; filters between them don't break the row. Null when the words
 * aren't there.
 */
private fun findWordRun(tokens: List<QueryToken>, words: List<String>, taken: Set<Int> = emptySet()): List<Int>? =
    tokens.indices
        .filter { it !in taken && tokens[it].type != TokenType.FILTER }
        .windowed(words.size)
        .firstOrNull { run ->
            run.zip(words).all { (index, word) ->
                val token = tokens[index]

                isPlainWord(token) && token.value.lowercase() == word.lowercase()
            }
        }

/** Whether `token` is the filter the marker added, still holding the value it read. */
private fun isReadFilter(token: QueryToken, marker: ReadMarker): Boolean =
    token.type == TokenType.FILTER &&
        !token.negated &&
        token.key == marker.key.key &&
        token.value.lowercase() == marker.value.lowercase()

/** The keys whose one filter still holds the value read from the user's words. */
fun getReadKeys(tokens: List<QueryToken>): Set<FilterKey> =
    tokens
        .mapNotNull { toReadMarker(it) }
        .filter { marker ->
            val only = getFilterTokens(tokens, marker.key).singleOrNull()

            only != null && isReadFilter(only, marker)
        }
        .map { it.key }
        .toSet()

/**
 * `query` as it was typed or picked: without its read markers and the filters that still hold what was read
 * from the words.
 */
fun toUnreadQuery(query: String): String {
    val tokens = tokenizeQuery(query)
    val readKeys = getReadKeys(tokens)

    return serializeQuery(tokens.filterNot { toReadMarker(it) != null || FilterKey.fromKey(it.key) in readKeys })
}

fun hasReadMarkers(query: String): Boolean = tokenizeQuery(query).any { toReadMarker(it) != null }

/**
 * The tokens search runs on. Markers go, and so do the words of each marker whose key has a filter,
 * whatever its value now. With no filter of that key left the marker is orphaned: its words are searched.
 */
fun toSearchedTokens(tokens: List<QueryToken>): List<QueryToken> {
    val unmarked = tokens.filter { toReadMarker(it) == null }
    val filteredKeys = unmarked.filter { it.type == TokenType.FILTER }.map { it.key }.toSet()
    // By position: the same word typed twice makes two equal tokens, and a marker takes only one.
    val read = tokens
        .mapNotNull { toReadMarker(it) }
        .filter { it.key.key in filteredKeys }
        .fold(emptySet<Int>()) { taken, marker -> taken + findWordRun(unmarked, marker.words, taken).orEmpty() }

    return unmarked.filterIndexed { index, _ -> index !in read }
}

/**
 * `tokens` without the markers whose words are no longer in `text`, and without the filters still holding
 * what those words said. A filter whose value was changed since stays.
 */
internal fun dropDeletedReads(tokens: List<QueryToken>, text: List<QueryToken>): List<QueryToken> {
    val deleted = tokens.mapNotNull { token ->
        toReadMarker(token)?.takeIf { findWordRun(text, it.words) == null }?.let { token to it }
    }

    return tokens.filterNot { token ->
        deleted.any { (markerToken, marker) -> token === markerToken || isReadFilter(token, marker) }
    }
}
