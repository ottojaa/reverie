package com.reverie.app.data.image

import android.content.ContentUris
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Point
import android.graphics.drawable.BitmapDrawable
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.CancellationSignal
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.util.Size
import coil.ImageLoader
import coil.decode.DataSource
import coil.fetch.DrawableResult
import coil.fetch.FetchResult
import coil.fetch.Fetcher
import coil.key.Keyer
import coil.request.Options
import coil.size.Dimension
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope

/** An image-loader model: a still frame of a video on this phone. Coil on its own draws nothing for one. */
data class VideoThumbnail(val uri: Uri)

/** Where a still frame of a video can come from. */
internal enum class ThumbnailSource { MEDIA_STORE, DOCUMENT_PROVIDER, VIDEO_FILE }

/** The sources to try for [uri], best first. Reading the video file itself works for any of them, at a cost. */
internal fun thumbnailSources(uri: Uri, isDocument: Boolean): List<ThumbnailSource> = when {
    uri.authority == MediaStore.AUTHORITY -> listOf(ThumbnailSource.MEDIA_STORE, ThumbnailSource.VIDEO_FILE)
    isDocument -> listOf(ThumbnailSource.DOCUMENT_PROVIDER, ThumbnailSource.VIDEO_FILE)
    else -> listOf(ThumbnailSource.VIDEO_FILE)
}

/**
 * The same video named through MediaStore's video collection. Android 10 has no thumbnail for an item named
 * through the generic "file" collection, which is how the media picker's query names them.
 */
internal fun toVideoCollectionUri(uri: Uri): Uri {
    if (uri.pathSegments.getOrNull(1) != "file") return uri
    val videos = MediaStore.Video.Media.getContentUri(MediaStore.getVolumeName(uri))
    return ContentUris.withAppendedId(videos, ContentUris.parseId(uri))
}

// A fling over a grid asks for many frames at once. Those still waiting here are dropped when their tile goes.
private val frameDispatcher = Dispatchers.IO.limitedParallelism(4)

private const val DEFAULT_TILE_PX = 256

/** The longer side to ask for: twice the tile's, so a wide or tall frame still fills it once cropped. */
private fun Options.toFrameSidePx(): Int {
    val sides = listOf(size.width, size.height).mapNotNull { (it as? Dimension.Pixels)?.px }
    return 2 * (sides.maxOrNull() ?: DEFAULT_TILE_PX)
}

/** Keeps loaded frames in the memory cache, one per video and size. */
class VideoThumbnailKeyer : Keyer<VideoThumbnail> {
    override fun key(data: VideoThumbnail, options: Options) = "video-frame:${data.uri}:${options.toFrameSidePx()}"
}

/** Loads a [VideoThumbnail]. Fails when no source has a frame, as for a corrupt video. */
class VideoThumbnailFetcher(private val uri: Uri, private val options: Options) : Fetcher {
    private val context: Context = options.context
    private val side = options.toFrameSidePx()

    override suspend fun fetch(): FetchResult {
        val sources = thumbnailSources(uri, DocumentsContract.isDocumentUri(context, uri))
        // Once cancelled, no further source is tried.
        val frame = cancellable { signal ->
            sources.firstNotNullOfOrNull { if (signal.isCanceled) null else loadFrom(it, signal) }
        }
        checkNotNull(frame) { "No frame found in video: $uri" }
        return DrawableResult(BitmapDrawable(context.resources, frame), isSampled = false, dataSource = DataSource.DISK)
    }

    /** Runs the blocking [load] off the caller's thread, and signals it when the request is cancelled. */
    private suspend fun <T> cancellable(load: (CancellationSignal) -> T): T = coroutineScope {
        val signal = CancellationSignal()
        val loading = async(frameDispatcher) { load(signal) }
        try {
            loading.await()
        } catch (e: CancellationException) {
            signal.cancel()
            throw e
        }
    }

    /**
     * Null when [source] has no frame, whatever its reason: another app's provider may fail in any way. That
     * covers a cancelled request too: letting its exception out would end the cancelled load as a failed one.
     */
    private fun loadFrom(source: ThumbnailSource, signal: CancellationSignal): Bitmap? = try {
        when (source) {
            ThumbnailSource.MEDIA_STORE ->
                context.contentResolver.loadThumbnail(toVideoCollectionUri(uri), Size(side, side), signal)
            ThumbnailSource.DOCUMENT_PROVIDER ->
                DocumentsContract.getDocumentThumbnail(context.contentResolver, uri, Point(side, side), signal)
            ThumbnailSource.VIDEO_FILE -> decodeFrame()
        }
    } catch (e: Exception) {
        null
    }

    private fun decodeFrame(): Bitmap? = MediaMetadataRetriever().use { retriever ->
        retriever.setDataSource(context, uri)
        // -1: whichever frame the decoder considers representative.
        retriever.getScaledFrameAtTime(-1, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, side, side)
    }

    class Factory : Fetcher.Factory<VideoThumbnail> {
        override fun create(data: VideoThumbnail, options: Options, imageLoader: ImageLoader): Fetcher =
            VideoThumbnailFetcher(data.uri, options)
    }
}
