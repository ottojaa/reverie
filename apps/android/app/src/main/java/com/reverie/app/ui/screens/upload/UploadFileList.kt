package com.reverie.app.ui.screens.upload

import android.net.Uri
import androidx.compose.ui.graphics.Shape
import androidx.compose.foundation.shape.CornerSize
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.reverie.app.data.image.VideoThumbnail
import com.reverie.app.domain.upload.ContentFinding
import com.reverie.app.domain.upload.describeContent
import com.reverie.app.domain.upload.describeNameConflict
import com.reverie.app.ui.components.fileTypeLabel
import com.reverie.app.ui.theme.ReverieTheme


/** One file of the upload list, and under it the decision it needs when the check found something. */
@Composable
internal fun UploadFileRow(
    file: PickedFile,
    finding: ContentFinding?,
    folderName: String,
    uploadAnyway: Boolean,
    onUploadAnyway: (Boolean) -> Unit,
    isFirst: Boolean,
    isLast: Boolean,
) {
    Column(
        Modifier
            .fillMaxWidth()
            .clip(cardSlice(isFirst, isLast))
            .background(MaterialTheme.colorScheme.surfaceContainer),
    ) {
        Row(
            Modifier.heightIn(min = 68.dp).padding(horizontal = 14.dp, vertical = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            FileThumbnail(file)
            Column(Modifier.weight(1f)) {
                Text(file.name, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                FileNotes(file, finding, folderName, uploadAnyway)
            }
        }
        if (finding?.result?.content != null) SkipOrUpload(uploadAnyway, onUploadAnyway)
        if (!isLast) HorizontalDivider(color = MaterialTheme.colorScheme.background)
    }
}

/** One row's share of the list's card: only the first and last rows have its corners. */
@Composable
private fun cardSlice(isFirst: Boolean, isLast: Boolean): Shape {
    val card = MaterialTheme.shapes.large
    val square = CornerSize(0.dp)
    return card.copy(
        topStart = if (isFirst) card.topStart else square,
        topEnd = if (isFirst) card.topEnd else square,
        bottomStart = if (isLast) card.bottomStart else square,
        bottomEnd = if (isLast) card.bottomEnd else square,
    )
}

/** What the image loader draws for a picked file: the photo itself, a frame of a video, nothing for the rest. */
internal fun toThumbnailModel(uri: Uri, mimeType: String?): Any? = when {
    mimeType == null -> null
    mimeType.startsWith("image/") -> uri
    mimeType.startsWith("video/") -> VideoThumbnail(uri)
    else -> null
}

/** The picture of a photo or video; the file type's name for anything else, or one that has no picture. */
@Composable
private fun FileThumbnail(file: PickedFile) {
    Box(
        Modifier.size(44.dp).clip(MaterialTheme.shapes.medium).background(MaterialTheme.colorScheme.surfaceContainerHighest),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            fileTypeLabel(file.mimeType.orEmpty(), file.name),
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.SemiBold,
            maxLines = 1,
        )
        toThumbnailModel(file.uri, file.mimeType)?.let { model ->
            AsyncImage(model = model, contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
        }
    }
}

/** The line under a file's name: its kind and size, or where it already is and what happens to it. */
@Composable
private fun FileNotes(file: PickedFile, finding: ContentFinding?, folderName: String, uploadAnyway: Boolean) {
    val found = finding?.result?.content?.let { describeContent(it, finding.name) }
    val line = if (found == null) {
        toFileMeta(file)
    } else {
        listOfNotNull(found.label, found.detail, "skipped".takeUnless { uploadAnyway }).joinToString(" · ")
    }
    Text(line, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    if (finding?.result?.name_conflict == true) {
        Text(
            describeNameConflict(folderName, finding.hasContentMatch),
            style = MaterialTheme.typography.bodySmall,
            color = ReverieTheme.extendedColors.warning,
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun SkipOrUpload(uploadAnyway: Boolean, onUploadAnyway: (Boolean) -> Unit) {
    SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().padding(start = 14.dp, end = 14.dp, bottom = 12.dp)) {
        SegmentedButton(
            selected = !uploadAnyway,
            onClick = { onUploadAnyway(false) },
            shape = SegmentedButtonDefaults.itemShape(index = 0, count = 2),
        ) { Text("Skip") }
        SegmentedButton(
            selected = uploadAnyway,
            onClick = { onUploadAnyway(true) },
            shape = SegmentedButtonDefaults.itemShape(index = 1, count = 2),
        ) { Text("Upload anyway") }
    }
}
