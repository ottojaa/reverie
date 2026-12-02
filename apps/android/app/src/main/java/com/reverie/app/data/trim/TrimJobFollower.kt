package com.reverie.app.data.trim

import com.reverie.app.data.api.DocumentsApi
import com.reverie.app.data.api.model.JobDto
import com.reverie.app.data.api.model.JobEventDto
import com.reverie.app.data.api.model.JobEventType
import com.reverie.app.data.api.model.JobStatus
import com.reverie.app.data.realtime.DocumentJobEvents
import com.reverie.app.data.repository.DocumentRepository
import com.reverie.app.di.ApplicationScope
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.drop
import kotlinx.coroutines.flow.filter
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import javax.inject.Inject
import javax.inject.Singleton
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

/** Where a followed video trim stands, per document. */
sealed interface TrimJobState {
    /** Queued or running on the server: the viewer shows "Trimming…". */
    data class Pending(val jobId: String) : TrimJobState

    /** The trim failed; the video is as it was. Shown once, then [TrimJobFollower.dismiss]ed. */
    data object Failed : TrimJobState

    /** The video changed elsewhere while it was being trimmed, so the cut was dropped. Shown once. */
    data object Conflict : TrimJobState

    /** "Save copy" finished: the copy is the video to open. Used once. */
    data class Copied(val newDocumentId: String) : TrimJobState
}

/** What the follower needs from the server. */
interface TrimJobSource {
    /** The job as the server has it now; null when it is gone (a revert or a newer request cancelled it). */
    suspend fun fetchJob(jobId: String): JobDto?

    /** Reads the document again and tells the grid and the viewer it changed. */
    suspend fun reloadDocument(documentId: String)
}

/**
 * Follows video trims on the server until they settle, for as long as the app runs: it outlives the trimmer and the
 * viewer, so a trim started in one and watched from the other (or from a new process, see [follow]) ends the same way.
 *
 * A job settles by asking the server for it (`GET /jobs/:id`), never by trusting an event alone: right away (it may
 * have finished while the app was away), on every event for it, when the socket comes back or the app returns to the
 * foreground, and every [pollInterval] while the app is open and the socket is down. The document is reloaded when
 * the job ends, however it ended.
 */
@Singleton
class TrimJobFollower(
    private val source: TrimJobSource,
    private val jobEvents: DocumentJobEvents,
    private val scope: CoroutineScope,
    private val pollInterval: Duration = POLL_INTERVAL,
    private val now: () -> Long = System::currentTimeMillis,
) {
    @Inject
    constructor(
        documentsApi: DocumentsApi,
        documents: DocumentRepository,
        jobEvents: DocumentJobEvents,
        @ApplicationScope scope: CoroutineScope,
    ) : this(
        object : TrimJobSource {
            override suspend fun fetchJob(jobId: String): JobDto? = documentsApi.job(jobId)

            override suspend fun reloadDocument(documentId: String) {
                documents.fetchEditedDocument(documentId)
            }
        },
        jobEvents,
        scope,
    )

    private val _states = MutableStateFlow<Map<String, TrimJobState>>(emptyMap())

    /** The state of the trim of each document that has one (or just had one that failed or made a copy). */
    val states: StateFlow<Map<String, TrimJobState>> = _states.asStateFlow()

    private class Following(val jobId: String, val triggers: Channel<Unit>, var job: Job? = null)

    private val following = mutableMapOf<String, Following>()
    private val settledAt = mutableMapOf<String, Long>()

    /**
     * Starts following [jobId], the trim of [documentId]. Following the same job again does nothing, so the
     * viewer can call it on every load of the document: that is also how a trim started before the app was killed
     * is picked up again (the document says it has a job).
     */
    @Synchronized
    fun follow(documentId: String, jobId: String) {
        if (following[documentId]?.jobId == jobId) return
        following.remove(documentId)?.job?.cancel()
        settledAt -= documentId
        _states.update { it + (documentId to TrimJobState.Pending(jobId)) }
        val entry = Following(jobId, Channel(Channel.CONFLATED))
        following[documentId] = entry
        entry.job = scope.launch { run(documentId, entry) }
    }

    /**
     * The viewer read [documentId] and it has no trim running. If the follower still holds a pending one, an event
     * may have been lost (the job ended before the room was joined): ask the server again.
     */
    @Synchronized
    fun recheck(documentId: String) {
        following[documentId]?.triggers?.trySend(Unit)
    }

    /** The viewer has shown or used a state that does not follow a running job. */
    @Synchronized
    fun dismiss(documentId: String) {
        settledAt -= documentId
        _states.update { states -> if (states[documentId] is TrimJobState.Pending) states else states - documentId }
    }

    /**
     * Drops the outcomes that settled more than [OUTCOME_LIFETIME] ago and were never shown, so one that settled while
     * no viewer was open does not turn up much later.
     */
    @Synchronized
    fun dismissStale() {
        val limit = now() - OUTCOME_LIFETIME_MS
        val stale = settledAt.filterValues { it < limit }.keys
        if (stale.isEmpty()) return
        settledAt -= stale
        _states.update { it - stale }
    }

    private suspend fun run(documentId: String, entry: Following) {
        val jobId = entry.jobId
        // Events only reach a client that joined the document's room, and the viewer's room ends with the viewer.
        val room = jobEvents.subscribeDocument(documentId)
        try {
            val outcome = awaitOutcome(jobId, entry.triggers)
            reload(documentId)
            finish(documentId, jobId, outcome)
        } finally {
            room.close()
        }
    }

    /** Returns how the job ended, or null when it ended leaving nothing to show. */
    private suspend fun awaitOutcome(jobId: String, triggers: Channel<Unit>): TrimJobState? = coroutineScope {
        val watchers = launch {
            launch { jobEvents.events.filter { it.settles(jobId) }.collect { triggers.trySend(Unit) } }
            launch { jobEvents.connected.drop(1).filter { it }.collect { triggers.trySend(Unit) } }
            launch { jobEvents.foregrounded.drop(1).filter { it }.collect { triggers.trySend(Unit) } }
            launch { pollWhileSocketIsDown(triggers) }
        }
        triggers.trySend(Unit)
        var ended: Look.Ended? = null
        for (trigger in triggers) {
            ended = look(jobId) as? Look.Ended
            if (ended != null) break
        }
        watchers.cancel()
        ended?.state
    }

    private suspend fun pollWhileSocketIsDown(triggers: Channel<Unit>) {
        combine(jobEvents.connected, jobEvents.foregrounded) { connected, foreground -> !connected && foreground }
            .distinctUntilChanged()
            .collectLatest { down ->
                if (!down) return@collectLatest
                while (true) {
                    delay(pollInterval)
                    triggers.trySend(Unit)
                }
            }
    }

    /** What the server says now: still running, or how the job ended. */
    private suspend fun look(jobId: String): Look {
        val job = try {
            source.fetchJob(jobId)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // Unreachable for now: the next trigger asks again.
            return Look.Running
        } ?: return Look.Ended(null)
        return when (job.status) {
            JobStatus.PENDING, JobStatus.PROCESSING -> Look.Running
            JobStatus.SKIPPED -> Look.Ended(null)
            JobStatus.COMPLETE -> Look.Ended(job.resultField("newDocumentId")?.let { TrimJobState.Copied(it) })
            JobStatus.FAILED -> Look.Ended(
                if (job.resultField("code") == EDIT_CONFLICT_CODE) TrimJobState.Conflict else TrimJobState.Failed,
            )
        }
    }

    private suspend fun reload(documentId: String) {
        try {
            source.reloadDocument(documentId)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // The viewer reads the document again on its own events; the state below still ends "Trimming…".
        }
    }

    @Synchronized
    private fun finish(documentId: String, jobId: String, outcome: TrimJobState?) {
        if (following[documentId]?.jobId != jobId) return
        following.remove(documentId)
        if (outcome == null) settledAt -= documentId else settledAt[documentId] = now()
        _states.update { if (outcome == null) it - documentId else it + (documentId to outcome) }
    }

    private fun JobEventDto.settles(jobId: String): Boolean =
        job_id == jobId && (type == JobEventType.COMPLETE || type == JobEventType.FAILED)

    private fun JobDto.resultField(name: String): String? {
        val obj = result as? JsonObject ?: return null
        return (obj[name] as? JsonPrimitive)?.contentOrNull
    }

    companion object {
        /** The job code the server gives a trim that lost a race with another change of the video. */
        const val EDIT_CONFLICT_CODE = "edit_conflict"
        private val POLL_INTERVAL = 5.seconds

        /** How long an outcome waits for a viewer to show it. */
        const val OUTCOME_LIFETIME_MS = 60_000L
    }

    private sealed interface Look {
        data object Running : Look

        /** [state] is null when the job left nothing to show (it was skipped or is gone). */
        data class Ended(val state: TrimJobState?) : Look
    }
}
