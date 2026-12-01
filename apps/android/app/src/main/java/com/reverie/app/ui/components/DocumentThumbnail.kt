package com.reverie.app.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import coil.network.HttpException
import coil.request.CachePolicy
import coil.request.ImageRequest
import com.reverie.app.data.api.model.DocumentKind
import com.reverie.app.data.image.thumbnailMemoryCacheKey
import com.reverie.app.domain.model.ThumbnailRef
import com.reverie.app.domain.model.thumbnailVersionOf
import com.reverie.app.domain.model.ThumbnailSize
import com.reverie.app.util.formatDuration

/**
 * The thumbnail fill for a document: a cropped image, or the neutral extension block when there's no
 * rendered preview. [isCaptioned] adds the filename to that block, so files with no picture are still
 * tellable apart in a grid. Takes plain values so a [DocumentDto] and a search result share it.
 */
@Composable
fun DocumentThumbnail(
    documentId: String,
    mimeType: String,
    filename: String,
    blurhash: String?,
    hasThumbnail: Boolean,
    modifier: Modifier = Modifier,
    size: ThumbnailSize = ThumbnailSize.MD,
    // The hash of the document's file, when the caller has it: it names the version asked for, so an edited photo
    // never shows its old thumbnail. Without it the server's current thumbnail is asked for.
    fileHash: String? = null,
    // READ_ONLY reads a thumbnail some other screen already cached but never writes one.
    diskCachePolicy: CachePolicy = CachePolicy.ENABLED,
    isCaptioned: Boolean = false,
) {
    if (hasThumbnail) {
        val placeholder = rememberBlurhashPainter(blurhash)
        val onMissed = LocalOnThumbnailMissed.current
        val ref = ThumbnailRef(documentId, size, thumbnailVersionOf(fileHash))
        Box(modifier.background(MaterialTheme.colorScheme.surfaceContainerHighest)) {
            AsyncImage(
                // Explicit memory-cache key so the viewer can reuse this exact decoded bitmap as
                // its placeholder during the container transform (see thumbnailMemoryCacheKey).
                model = ImageRequest.Builder(LocalContext.current)
                    .data(ref)
                    .memoryCacheKey(thumbnailMemoryCacheKey(ref))
                    .diskCachePolicy(diskCachePolicy)
                    // Coil loads again only when the request differs. This makes it differ when a
                    // missed thumbnail starts being awaited, and again when its job has finished.
                    .setParameter("awaited", documentId in LocalAwaitedThumbnails.current)
                    .build(),
                contentDescription = filename,
                contentScale = ContentScale.Crop,
                placeholder = placeholder,
                error = placeholder,
                // Only a refusal from the server: an unreachable server says nothing about the job.
                onError = { if (it.result.throwable is HttpException) onMissed(documentId) },
                modifier = Modifier.matchParentSize(),
            )
        }
        return
    }

    FileKindBlock(mimeType, filename, modifier, caption = filename.takeIf { isCaptioned })
}

/**
 * A gallery tile's full visual: a photo or video as its [DocumentThumbnail], any other file as its
 * [FileGridTile], under the marks of the top corner: the favourite star and a video's length. Shared by the
 * document grid ([DocumentCard]) and the Search grid.
 */
@Composable
fun GalleryThumbnail(
    documentId: String,
    mimeType: String,
    filename: String,
    blurhash: String?,
    hasThumbnail: Boolean,
    modifier: Modifier = Modifier,
    size: ThumbnailSize = ThumbnailSize.MD,
    fileHash: String? = null,
    durationSeconds: Double? = null,
    isStarred: Boolean = false,
) {
    val kind = DocumentKind.of(mimeType)
    Box(modifier) {
        val thumbnail: @Composable (Modifier) -> Unit = { picture ->
            DocumentThumbnail(
                documentId = documentId,
                mimeType = mimeType,
                filename = filename,
                blurhash = blurhash,
                hasThumbnail = hasThumbnail,
                size = size,
                fileHash = fileHash,
                modifier = picture,
                isCaptioned = true,
            )
        }
        if (kind == DocumentKind.FILE) {
            FileGridTile(mimeType, filename, hasThumbnail, Modifier.matchParentSize(), caption = filename, thumbnail)
        } else {
            thumbnail(Modifier.matchParentSize())
        }
        Row(
            modifier = Modifier.align(Alignment.TopEnd).padding(6.dp),
            horizontalArrangement = Arrangement.spacedBy(4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            if (isStarred) StarredBadge()
            if (kind == DocumentKind.VIDEO) VideoBadge(durationSeconds)
        }
    }
}

/** The one mark of a video on a tile: a play triangle and, when it is known, the length. */
@Composable
internal fun VideoBadge(seconds: Double?, modifier: Modifier = Modifier) {
    Row(
        modifier = modifier
            .background(Color.Black.copy(alpha = 0.55f), MaterialTheme.shapes.small)
            .padding(start = 4.dp, top = 2.dp, end = 6.dp, bottom = 2.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Icon(Icons.Filled.PlayArrow, contentDescription = "Video", tint = Color.White, modifier = Modifier.size(12.dp))
        if (seconds == null) return@Row
        Text(
            text = formatDuration(seconds),
            style = MaterialTheme.typography.labelSmall.copy(fontSize = 11.sp, letterSpacing = 0.sp, fontFeatureSettings = "tnum"),
            color = Color.White,
        )
    }
}

/** Short uppercase label for a file: its extension when short, else a MIME-derived fallback. */
internal fun fileTypeLabel(mime: String, filename: String): String {
    val ext = filename.substringAfterLast('.', "").uppercase()
    if (ext.isNotEmpty() && ext.length <= 4) return ext
    return when {
        mime == "application/pdf" -> "PDF"
        mime == "application/json" -> "JSON"
        mime.startsWith("text/") -> "TXT"
        else -> "FILE"
    }
}
