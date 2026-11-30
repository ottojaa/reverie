package com.reverie.app.data.backup

import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.update
import javax.inject.Inject
import javax.inject.Singleton

/**
 * Follows the pass at work, for screens to show. The backup's tally is stored, so passes count on from
 * each other; everything else lives only in memory, so nothing old is shown after the process dies.
 */
@Singleton
class BackupProgressMonitor @Inject constructor(private val settings: BackupSettingsRepository) {

    private data class Sending(val mediaId: Long, val upload: CurrentUpload)

    /** [sending] is in the order the uploads started. */
    private data class Live(val tally: BackupTally, val total: Int, val sending: List<Sending> = emptyList())

    private val live = MutableStateFlow<Live?>(null)

    /**
     * What the latest pass had in hand, kept after it ends so the next one has it to show while it looks for
     * its files. Null before a first pass, and once the backup is finished or its stored count dropped (backup
     * switched off, library changed). Of several uploads side by side, the one that started first is shown
     * until it ends, so the name doesn't jump between them.
     */
    val progress: Flow<BackupProgress?> = combine(live, settings.tally) { state, stored ->
        state
            ?.takeUnless { it.tally.done > 0 && stored.done == 0 }
            ?.let { BackupProgress(it.tally, it.total, it.sending.firstOrNull()?.upload) }
    }.distinctUntilChanged()

    /** A pass has [queue] ahead of it. */
    suspend fun queued(queue: Collection<BackupMedia>) {
        val tally = settings.tally.first()
        live.value = Live(tally, tally.countWith(queue).total)
    }

    /** Adds one file's outcome to the tally. */
    suspend fun count(outcome: (BackupTally) -> BackupTally) {
        val tally = settings.updateTally(outcome)
        // Of uploads side by side, an earlier count can get here after a later one.
        live.update { state -> state?.copy(tally = maxOf(tally, state.tally, compareBy(BackupTally::done))) }
    }

    /** Shows [media] as going up while [send] runs; [send] reports the bytes sent, from any thread. */
    suspend fun <T> sending(media: BackupMedia, send: suspend (onBytes: (sent: Long, total: Long) -> Unit) -> T): T {
        live.update { it?.copy(sending = it.sending + Sending(media.id, CurrentUpload(media.displayName))) }
        try {
            return send { sent, total -> showSent(media.id, toPercent(sent, total)) }
        } finally {
            live.update { state -> state?.copy(sending = state.sending.filterNot { it.mediaId == media.id }) }
        }
    }

    /** A pass found nothing left to do: whatever comes next is a new backup. */
    suspend fun finishBackup() {
        live.value = null
        settings.clearTally()
    }

    /** The pass is over, with the backup finished or not: nothing is going up any more. */
    fun endPass() {
        live.update { it?.copy(sending = emptyList()) }
    }

    private fun showSent(mediaId: Long, percent: Int?) = live.update { state ->
        state?.copy(
            sending = state.sending.map {
                if (it.mediaId == mediaId) it.copy(upload = it.upload.copy(percent = percent)) else it
            },
        )
    }

    private fun toPercent(sent: Long, total: Long): Int? =
        if (total > 0) (sent * 100 / total).coerceIn(0, 100).toInt() else null
}
