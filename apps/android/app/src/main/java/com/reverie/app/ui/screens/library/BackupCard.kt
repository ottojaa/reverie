package com.reverie.app.ui.screens.library

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.reverie.app.ui.components.BackupCardText
import com.reverie.app.ui.theme.ReverieTheme

private const val PAUSED_BAR_ALPHA = 0.4f

/** A backup under way or on hold. Touching it opens the backup settings. */
@Composable
internal fun BackupCard(card: BackupCardText, icon: ImageVector, onClick: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 20.dp, top = 4.dp, end = 20.dp, bottom = 12.dp)
            .clip(MaterialTheme.shapes.large)
            .background(ReverieTheme.cardColor)
            .clickable(onClickLabel = "Open backup settings", role = Role.Button, onClick = onClick)
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        TitleRow(card, icon)
        card.fraction?.let { ProgressBar(it, card.isPaused) }
        DetailRow(card)
        card.outcomes?.let { QuietText(it, maxLines = 2) }
    }
}

@Composable
private fun TitleRow(card: BackupCardText, icon: ImageVector) {
    val colors = MaterialTheme.colorScheme
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        val tint = if (card.isPaused) colors.onSurfaceVariant else colors.primary
        Icon(icon, contentDescription = null, tint = tint, modifier = Modifier.size(18.dp))
        Text(
            card.title,
            fontSize = 14.sp,
            lineHeight = 20.sp,
            fontWeight = FontWeight.Medium,
            maxLines = 2,
            modifier = Modifier.weight(1f),
        )
        card.count?.let { QuietText(it) }
    }
}

@Composable
private fun ProgressBar(fraction: Float, isPaused: Boolean) {
    val shown by animateFloatAsState(fraction, animationSpec = tween(200, easing = LinearEasing), label = "backup")
    LinearProgressIndicator(
        progress = { shown },
        modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp).alpha(if (isPaused) PAUSED_BAR_ALPHA else 1f),
        color = MaterialTheme.colorScheme.primary,
    )
}

@Composable
private fun DetailRow(card: BackupCardText) {
    Row {
        // A long file name gives way, so the percentage after it is always readable.
        QuietText(card.detail, Modifier.weight(1f, fill = false), maxLines = if (card.isPaused) 2 else 1)
        card.detailEnd?.let { QuietText(it) }
    }
}

@Composable
private fun QuietText(text: String, modifier: Modifier = Modifier, maxLines: Int = 1) {
    Text(
        text,
        modifier = modifier,
        fontSize = 13.sp,
        lineHeight = 18.sp,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        maxLines = maxLines,
        overflow = TextOverflow.Ellipsis,
    )
}
