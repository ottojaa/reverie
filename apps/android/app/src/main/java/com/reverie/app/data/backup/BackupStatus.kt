package com.reverie.app.data.backup

import android.content.Context
import com.reverie.app.data.connectivity.ConnectivityMonitor
import com.reverie.app.data.local.dao.BackupDao
import com.reverie.app.data.local.entity.BackupRetryEntity
import com.reverie.app.di.IoDispatcher
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.CoroutineDispatcher
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.flowOn
import kotlinx.coroutines.flow.transformLatest
import kotlinx.coroutines.flow.update
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.coroutines.cancellation.CancellationException

/** Where photo backup stands, in as few cases as a person needs to tell apart. */
sealed interface BackupStatus {
    /** Not worked out yet, or the phone's photos could not be read just now. */
    data object Unknown : BackupStatus

    data object Off : BackupStatus

    /** Switched on, with no album chosen or no answer yet on what to back up. */
    data object NotSetUp : BackupStatus

    /** A run is going; [progress] is null until it knows what it has to do. */
    data class Running(val progress: BackupProgress? = null) : BackupStatus

    /** Files are waiting for [reason]; [count] is how far the backup got, null when there is nothing it can count. */
    data class Paused(val reason: PauseReason, val count: BackupCount? = null) : BackupStatus

    /** The last run failed, an album's folder takes no uploads, or the app may not see all of the photos. */
    data object NeedsAttention : BackupStatus

    /** [count] albums appeared on the phone, or were renamed there, and the user hasn't said whether to back them up. */
    data class NewAlbums(val count: Int) : BackupStatus

    data class Waiting(val count: Int) : BackupStatus

    data object Complete : BackupStatus
}

/** Why a backup with files left is not running, where it will carry on or the user knows what to do. */
sealed interface PauseReason {
    /** "Wi-Fi only" is on and the phone has no unmetered network. */
    data object Wifi : PauseReason

    /** The server asked to be left alone until [resumesAt]. */
    data class ServerBusy(val resumesAt: Long) : PauseReason

    /** All that is left is [count] videos too big for a background run. */
    data class LargeVideos(val count: Int) : PauseReason
}

/** Everything the status is worked out from, each as it changes. */
internal class BackupSignals(
    val settings: Flow<BackupSettings>,
    val isRunning: Flow<Boolean>,
    val isMetered: Flow<Boolean>,
    val ledgerIds: Flow<List<Long>>,
    val retries: Flow<List<BackupRetryEntity>>,
    val tally: Flow<BackupTally>,
    val progress: Flow<BackupProgress?>,
    /** Emits to have the phone's photos looked at again. */
    val checks: Flow<Int>,
)

/** What [backupStatus] looks at besides the run under way. */
private data class Snapshot(
    val settings: BackupSettings,
    val isRunning: Boolean,
    val isMetered: Boolean,
    val uploaded: Set<Long>,
    val parked: Set<Long>,
    val tally: BackupTally,
)

/**
 * The status as it changes. The phone's photos are only read when nothing else decides the answer, and
 * are read again whenever [BackupSignals.checks] emits (a photo taken since the last look is a file
 * waiting). Nothing announces the end of a wait the server asked for, so it is timed here. A run's progress changes many times a second, so it is added last and reads nothing.
 */
@OptIn(ExperimentalCoroutinesApi::class)
internal fun backupStatus(
    signals: BackupSignals,
    access: () -> MediaAccess,
    loadMedia: suspend () -> List<BackupMedia>,
    now: () -> Long,
): Flow<BackupStatus> = snapshots(signals)
    .transformLatest { snapshot ->
        while (true) {
            val status = toStatus(snapshot, access, loadMedia, now)
            emit(status)
            val busy = (status as? BackupStatus.Paused)?.reason as? PauseReason.ServerBusy ?: break
            delay(busy.resumesAt - now())
        }
    }
    .combine(signals.progress) { status, progress ->
        if (status is BackupStatus.Running) BackupStatus.Running(progress) else status
    }
    .distinctUntilChanged()

private fun snapshots(signals: BackupSignals): Flow<Snapshot> {
    val run = combine(signals.settings, signals.isRunning, signals.isMetered, ::Triple)
    val files = combine(signals.ledgerIds, signals.retries, signals.tally, ::Triple)
    return combine(run, files, signals.checks) { (settings, running, metered), (uploaded, retries, tally), _ ->
        Snapshot(settings, running, metered, uploaded.toSet(), parkedIds(retries), tally)
    }
}

private suspend fun toStatus(
    snapshot: Snapshot,
    access: () -> MediaAccess,
    loadMedia: suspend () -> List<BackupMedia>,
    now: () -> Long,
): BackupStatus {
    val settings = snapshot.settings
    val config = settings.toConfig()
    return when {
        !settings.enabled -> BackupStatus.Off
        config == null -> BackupStatus.NotSetUp
        snapshot.isRunning -> BackupStatus.Running()
        settings.hasAlbumProblem || access() != MediaAccess.Full -> BackupStatus.NeedsAttention
        else -> photoStatus(snapshot, config, loadMedia, now)
    }
}

/** The status where it takes a look at the phone's photos to tell. */
private suspend fun photoStatus(
    snapshot: Snapshot,
    config: BackupConfig,
    loadMedia: suspend () -> List<BackupMedia>,
    now: () -> Long,
): BackupStatus = try {
    toPhotoStatus(loadMedia(), snapshot, config, now())
} catch (cancelled: CancellationException) {
    throw cancelled
} catch (_: Exception) {
    // Saying "complete" without having looked would be a guess.
    if (snapshot.settings.lastError != null) BackupStatus.NeedsAttention else BackupStatus.Unknown
}

/**
 * New albums come before files waiting: nothing else would say that their photos are not being backed
 * up. A wait for Wi-Fi or for the server comes before the last run's error, which it is often the
 * cause of; an error that outlasts the wait is recorded again by the next run.
 */
private fun toPhotoStatus(media: List<BackupMedia>, snapshot: Snapshot, config: BackupConfig, now: Long): BackupStatus {
    val settings = snapshot.settings
    val hasFailed = settings.lastError != null
    val added = newAlbums(toAlbums(media), settings).size
    if (added > 0 && !hasFailed) return BackupStatus.NewAlbums(added)
    val pending = scanPending(media, config.bucketIds, snapshot.uploaded, config.addedAfter)
    val movable = pending.filterNot { it.id in snapshot.parked }
    val wait = if (movable.isEmpty()) null else waitReason(snapshot, now)
    return when {
        wait != null -> BackupStatus.Paused(wait, snapshot.tally.countWith(movable))
        hasFailed -> BackupStatus.NeedsAttention
        pending.isEmpty() -> BackupStatus.Complete
        movable.isEmpty() -> BackupStatus.Paused(PauseReason.LargeVideos(pending.size))
        else -> BackupStatus.Waiting(pending.size)
    }
}

/** What keeps a run from starting, if it is something that passes. */
private fun waitReason(snapshot: Snapshot, now: Long): PauseReason? {
    if (snapshot.settings.wifiOnly && snapshot.isMetered) return PauseReason.Wifi
    val wait = snapshot.settings.serverWait?.takeIf { it.left(now) > 0 } ?: return null
    return PauseReason.ServerBusy(wait.since + wait.lengthMs)
}

/** [backupStatus] over this phone's backup settings, work queue, network, upload ledger and photos. */
@Singleton
class BackupStatusSource @Inject constructor(
    private val settings: BackupSettingsRepository,
    private val scheduler: BackupScheduler,
    private val dao: BackupDao,
    private val media: BackupMediaSource,
    private val progress: BackupProgressMonitor,
    private val connectivity: ConnectivityMonitor,
    @ApplicationContext private val context: Context,
    @IoDispatcher private val io: CoroutineDispatcher,
) {
    private val checks = MutableStateFlow(0)

    fun observe(): Flow<BackupStatus> = backupStatus(
        signals = BackupSignals(
            settings = settings.settings,
            isRunning = scheduler.observeRunning(),
            isMetered = connectivity.observeMetered(),
            ledgerIds = dao.observeLedgerIds(),
            retries = dao.observeRetries(),
            tally = settings.tally,
            progress = progress.progress,
            checks = checks,
        ),
        access = { context.mediaAccess() },
        loadMedia = media::queryMedia,
        now = System::currentTimeMillis,
    ).flowOn(io)

    /** Look at the phone's photos again: call when a screen showing the status comes back to the front. */
    fun recheck() = checks.update { it + 1 }
}
