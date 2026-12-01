package com.reverie.app.data.image

import coil.ImageLoader
import com.reverie.app.data.api.ServerUrlProvider
import com.reverie.app.domain.model.ThumbnailRef
import com.reverie.app.domain.model.ThumbnailSize
import com.reverie.app.domain.model.thumbnailVersionOf
import dagger.Lazy
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Removes cached thumbnails from Coil's caches. [remove] is for a document that turns out to be
 * private after it was already cached: Coil keys its disk entries by the mapped thumbnail URL, so
 * we rebuild that URL per size and drop it. [clearMemory] is for logout, so decoded private
 * thumbnails don't outlive the session in the memory cache.
 */
@Singleton
class ThumbnailCachePurger @Inject constructor(
    private val imageLoader: Lazy<ImageLoader>,
    private val serverUrlProvider: ServerUrlProvider,
) {
    /** [fileHashes] (by document id) names the versioned entries to drop too; without one only the bare URL goes. */
    fun remove(documentIds: Collection<String>, fileHashes: Map<String, String> = emptyMap()) {
        val cache = imageLoader.get().diskCache ?: return
        for (id in documentIds) {
            val versions = listOf(null, thumbnailVersionOf(fileHashes[id])).distinct()
            for (size in ThumbnailSize.entries) {
                for (version in versions) {
                    cache.remove(toThumbnailUrl(serverUrlProvider.current(), ThumbnailRef(id, size, version)))
                }
            }
        }
    }

    fun clearMemory() {
        imageLoader.get().memoryCache?.clear()
    }
}
