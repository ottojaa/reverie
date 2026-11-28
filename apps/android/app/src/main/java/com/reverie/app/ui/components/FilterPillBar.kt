package com.reverie.app.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowDropDown
import androidx.compose.material.icons.outlined.CalendarToday
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.dp
import com.reverie.app.domain.search.FilterKey
import com.reverie.app.domain.search.formatDateRange

/**
 * Horizontally-scrolling filter pills: Type, Date and More, each opening a sheet. [leading] comes before
 * them. [moreValues] are the chosen values More is labelled with; it can also be selected without any.
 * A Type or Date pill in [readKeys] is marked as holding what was read from the typed words.
 */
@Composable
fun FilterPillBar(
    typeValues: List<String>,
    uploadedValue: String?,
    dateValue: String?,
    readKeys: Set<FilterKey>,
    moreValues: List<String>,
    isMoreActive: Boolean,
    hasAnyActive: Boolean,
    onOpenType: () -> Unit,
    onOpenDate: () -> Unit,
    onOpenMore: () -> Unit,
    onClearAll: () -> Unit,
    modifier: Modifier = Modifier,
    leading: (@Composable () -> Unit)? = null,
) {
    LazyRow(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        contentPadding = PaddingValues(horizontal = 16.dp),
    ) {
        if (leading != null) item(key = "leading") { leading() }
        item(key = "type") {
            DimensionPill(
                label = pillLabel("Type", typeValues.map(::typeLabel)),
                selected = typeValues.isNotEmpty(),
                isRead = FilterKey.TYPE in readKeys,
                onClick = onOpenType,
            )
        }
        item(key = "date") {
            DimensionPill(
                label = datePillLabel(uploadedValue, dateValue),
                selected = uploadedValue != null || dateValue != null,
                isRead = FilterKey.DATE in readKeys,
                leadingIcon = Icons.Outlined.CalendarToday,
                onClick = onOpenDate,
            )
        }
        item(key = "more") {
            DimensionPill(
                label = pillLabel("More", moreValues),
                selected = isMoreActive,
                leadingIcon = Icons.Outlined.Tune,
                onClick = onOpenMore,
            )
        }
        if (hasAnyActive) {
            item(key = "clear") { TextButton(onClick = onClearAll) { Text("Clear all") } }
        }
    }
}

@Composable
private fun DimensionPill(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
    isRead: Boolean = false,
    leadingIcon: ImageVector? = null,
) {
    FilterChip(
        selected = selected,
        onClick = onClick,
        shape = CircleShape,
        label = {
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(label)
                if (isRead) ReadMark()
            }
        },
        leadingIcon = leadingIcon?.let { { Icon(it, contentDescription = null, modifier = Modifier.size(18.dp)) } },
        trailingIcon = { Icon(Icons.Filled.ArrowDropDown, contentDescription = null, modifier = Modifier.size(18.dp)) },
    )
}

private fun pillLabel(base: String, active: List<String>): String = when {
    active.isEmpty() -> base
    active.size == 1 -> "$base: ${active.first().replaceFirstChar { it.uppercase() }}"
    else -> "$base: ${active.first().replaceFirstChar { it.uppercase() }} +${active.size - 1}"
}

@Composable
private fun ReadMark() {
    Text("✦", modifier = Modifier.clearAndSetSemantics { contentDescription = "Read from your words" })
}

private val TYPE_LABELS = mapOf(
    "photo" to "Photos",
    "document" to "Documents",
    "receipt" to "Receipts",
    "screenshot" to "Screenshots",
)

private fun typeLabel(value: String): String = TYPE_LABELS[value] ?: value

/** The date filtered on, saying which of the two dates it is; with both set, the upload one and a count. */
private fun datePillLabel(uploadedValue: String?, dateValue: String?): String {
    val set = listOfNotNull(
        uploadedValue?.let { "Uploaded: ${formatDateRange(it)}" },
        dateValue?.let { "Doc date: ${formatDateRange(it)}" },
    )
    val first = set.firstOrNull() ?: return "Date"

    return if (set.size == 1) first else "$first +1"
}
