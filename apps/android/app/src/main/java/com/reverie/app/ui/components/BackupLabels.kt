package com.reverie.app.ui.components

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CloudDone
import androidx.compose.material.icons.outlined.CloudOff
import androidx.compose.material.icons.outlined.CloudQueue
import androidx.compose.material.icons.outlined.CloudUpload
import androidx.compose.material.icons.outlined.ErrorOutline
import androidx.compose.material.icons.outlined.PauseCircle
import androidx.compose.ui.graphics.vector.ImageVector
import com.reverie.app.data.backup.BackupCount
import com.reverie.app.data.backup.BackupProgress
import com.reverie.app.data.backup.BackupStatus
import com.reverie.app.data.backup.BackupTally
import com.reverie.app.data.backup.CurrentUpload
import com.reverie.app.data.backup.PauseReason
import com.reverie.app.domain.counted
import com.reverie.app.util.formatClockTime
import java.time.ZoneId

/** "Backup complete · 252 files": where backup stands and how much the library holds. Null: nothing to say yet. */
internal fun backupLine(status: BackupStatus, total: Int?): String? {
    val files = total?.let { counted(it, "file") }

    fun after(state: String) = files?.let { "$it · ${state.replaceFirstChar(Char::lowercase)}" } ?: state

    return when (status) {
        BackupStatus.Unknown -> files
        BackupStatus.Off -> after("Backup off")
        BackupStatus.NotSetUp -> after("Backup not set up")
        is BackupStatus.Running -> "Backing up…"
        is BackupStatus.Paused -> pauseTitle(status.reason)
        is BackupStatus.Waiting -> counted(status.count, "file") + " waiting to back up"
        BackupStatus.NeedsAttention -> "Backup needs attention"
        is BackupStatus.NewAlbums -> counted(status.count, "new album") + " not backed up"
        BackupStatus.Complete -> listOfNotNull("Backup complete", files).joinToString(" · ")
    }
}

internal fun backupIcon(status: BackupStatus): ImageVector = when (status) {
    BackupStatus.Complete -> Icons.Outlined.CloudDone
    is BackupStatus.Running, is BackupStatus.Waiting -> Icons.Outlined.CloudUpload
    is BackupStatus.Paused -> Icons.Outlined.PauseCircle
    BackupStatus.Off, BackupStatus.NotSetUp -> Icons.Outlined.CloudOff
    BackupStatus.NeedsAttention, is BackupStatus.NewAlbums -> Icons.Outlined.ErrorOutline
    BackupStatus.Unknown -> Icons.Outlined.CloudQueue
}

/** What the card a backup under way or on hold is shown in says. */
internal data class BackupCardText(
    val title: String,
    /** How far the backup is, e.g. "142 of 412". */
    val count: String?,
    /** The share of the files done, for the bar. */
    val fraction: Float?,
    /** The file going up, or what has to happen before backup carries on. */
    val detail: String,
    /** Follows [detail] and stays whole when [detail] has to be cut short. */
    val detailEnd: String? = null,
    /** What became of the files done so far. */
    val outcomes: String? = null,
    val isPaused: Boolean = false,
)

/** Null when [status] says no more than the one line does. */
internal fun backupCard(status: BackupStatus, zone: ZoneId = ZoneId.systemDefault()): BackupCardText? = when (status) {
    is BackupStatus.Running -> status.progress?.takeIf { it.total > 0 }?.let(::runningCard)
    is BackupStatus.Paused -> pausedCard(status, zone)
    else -> null
}

private fun runningCard(progress: BackupProgress) = BackupCardText(
    title = "Backing up",
    count = countLabel(progress.count),
    fraction = fraction(progress.count),
    detail = progress.current?.name ?: "Checking files…",
    detailEnd = percentLabel(progress.current),
    outcomes = outcomesLabel(progress.tally),
)

private fun pausedCard(status: BackupStatus.Paused, zone: ZoneId) = BackupCardText(
    title = pauseTitle(status.reason),
    count = status.count?.let(::countLabel),
    fraction = status.count?.let(::fraction),
    detail = pauseHint(status.reason, zone),
    isPaused = true,
)

private fun countLabel(count: BackupCount) = "${count.done} of ${count.total}"

private fun fraction(count: BackupCount): Float = if (count.total > 0) count.done.toFloat() / count.total else 0f

private fun percentLabel(current: CurrentUpload?): String? = current?.percent?.let { " · $it%" }

/** "98 uploaded · 44 already in Reverie · 2 failed", without the parts that are zero; null before the first file. */
internal fun outcomesLabel(tally: BackupTally): String? = listOfNotNull(
    tally.uploaded.takeIf { it > 0 }?.let { "$it uploaded" },
    tally.skipped.takeIf { it > 0 }?.let { "$it already in Reverie" },
    tally.failed.takeIf { it > 0 }?.let { "$it failed" },
).joinToString(" · ").ifEmpty { null }

private fun pauseTitle(reason: PauseReason): String = when (reason) {
    PauseReason.Wifi -> "Waiting for Wi-Fi"
    is PauseReason.ServerBusy -> "Server asked to slow down"
    is PauseReason.LargeVideos ->
        counted(reason.count, "large video") + if (reason.count == 1) " needs the app open" else " need the app open"
}

private fun pauseHint(reason: PauseReason, zone: ZoneId): String = when (reason) {
    PauseReason.Wifi -> "Carries on once you're on Wi-Fi"
    is PauseReason.ServerBusy -> "Resumes at " + formatClockTime(reason.resumesAt, zone)
    is PauseReason.LargeVideos -> "Open backup settings and tap Back up now"
}
