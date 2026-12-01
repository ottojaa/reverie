package com.reverie.app.domain.model

/** A request for a document's thumbnail at a given size — resolved to the JWT-authed endpoint. */
data class ThumbnailRef(
    val documentId: String,
    val size: ThumbnailSize,
    // Names the file the thumbnail was made from (see [thumbnailVersionOf]); null when the caller does not know it.
    val version: String? = null,
)

/** How many hex digits of a file's hash name its thumbnail version in a request; the server compares by prefix. */
private const val VERSION_LENGTH = 12

/**
 * What goes after `?v=` for a document whose file has [fileHash]. An edit, a revert or a replaced file changes the
 * hash, so the request, and with it every cache key built from it, changes too; a revert brings the old one back.
 * Null for an unknown (empty) hash: the request then names no version and the server answers with the current one.
 */
fun thumbnailVersionOf(fileHash: String?): String? = fileHash?.take(VERSION_LENGTH)?.takeIf { it.isNotEmpty() }

enum class ThumbnailSize(val wire: String) {
    SM("sm"),
    MD("md"),
    LG("lg"),
}
