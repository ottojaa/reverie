package com.reverie.app.data.trim

import com.reverie.app.data.api.model.JobDto
import com.reverie.app.data.api.model.JobEventDto
import com.reverie.app.data.api.model.JobEventType
import com.reverie.app.data.api.model.JobStatus
import com.reverie.app.data.api.model.JobType
import com.reverie.app.data.api.model.TargetType
import com.reverie.app.data.realtime.DocumentJobEvents
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.time.Duration.Companion.seconds

@OptIn(ExperimentalCoroutinesApi::class)
class TrimJobFollowerTest {

    private class FakeSource : TrimJobSource {
        var job: JobDto? = null
        var reachable = true
        val looks = mutableListOf<String>()
        val reloaded = mutableListOf<String>()

        override suspend fun fetchJob(jobId: String): JobDto? {
            looks += jobId
            check(reachable) { "offline" }
            return job
        }

        override suspend fun reloadDocument(documentId: String) {
            reloaded += documentId
        }

        fun set(status: JobStatus, result: Map<String, String>? = null) {
            job = JobDto(
                id = "job-1", job_type = JobType.VIDEO_TRIM, target_type = TargetType.DOCUMENT, target_id = "doc-1",
                status = status, result = result?.let { JsonObject(it.mapValues { (_, v) -> JsonPrimitive(v) }) },
                created_at = "2024-01-01T00:00:00Z",
            )
        }
    }

    private class FakeJobEvents : DocumentJobEvents {
        private val feed = MutableSharedFlow<JobEventDto>(extraBufferCapacity = 16)
        override val events: SharedFlow<JobEventDto> = feed
        val connectedState = MutableStateFlow(true)
        val foregroundState = MutableStateFlow(true)
        override val connected: StateFlow<Boolean> get() = connectedState
        override val foregrounded: StateFlow<Boolean> get() = foregroundState
        val joined = mutableSetOf<String>()

        override suspend fun subscribeDocument(documentId: String): AutoCloseable {
            joined += documentId
            return AutoCloseable { joined -= documentId }
        }

        fun emit(type: JobEventType, jobId: String = "job-1") {
            feed.tryEmit(
                JobEventDto(
                    type = type, job_id = jobId, document_id = "doc-1", status = JobStatus.COMPLETE,
                    timestamp = "2024-01-01T00:00:00Z",
                ),
            )
        }
    }

    private class Harness(scope: TestScope) {
        val source = FakeSource()
        val events = FakeJobEvents()
        var clock = 0L
        val follower = TrimJobFollower(source, events, scope.backgroundScope, pollInterval = 5.seconds, now = { clock })
        val state get() = follower.states.value["doc-1"]
    }

    @Test
    fun `a running job shows as pending and joins the room`() = runTest {
        val h = Harness(this)
        h.source.set(JobStatus.PROCESSING)
        h.follower.follow("doc-1", "job-1")
        runCurrent()

        assertEquals(TrimJobState.Pending("job-1"), h.state)
        assertEquals(setOf("doc-1"), h.events.joined)
    }

    @Test
    fun `an event for the job settles it as done, reloads the document and leaves the room`() = runTest {
        val h = Harness(this)
        h.source.set(JobStatus.PROCESSING)
        h.follower.follow("doc-1", "job-1")
        runCurrent()

        h.source.set(JobStatus.COMPLETE, mapOf("outputPath" to "x"))
        h.events.emit(JobEventType.COMPLETE)
        runCurrent()

        assertNull(h.state)
        assertEquals(listOf("doc-1"), h.source.reloaded)
        assertTrue(h.events.joined.isEmpty())
    }

    @Test
    fun `an event for another job does nothing`() = runTest {
        val h = Harness(this)
        h.source.set(JobStatus.PROCESSING)
        h.follower.follow("doc-1", "job-1")
        runCurrent()
        val looks = h.source.looks.size

        h.events.emit(JobEventType.COMPLETE, jobId = "other")
        runCurrent()

        assertEquals(looks, h.source.looks.size)
        assertEquals(TrimJobState.Pending("job-1"), h.state)
    }

    @Test
    fun `a failed job is reported as failed and the document is still reloaded`() = runTest {
        val h = Harness(this)
        h.source.set(JobStatus.FAILED)
        h.follower.follow("doc-1", "job-1")
        runCurrent()

        assertEquals(TrimJobState.Failed, h.state)
        assertEquals(listOf("doc-1"), h.source.reloaded)
    }

    @Test
    fun `a job that lost a race is reported as a conflict`() = runTest {
        val h = Harness(this)
        h.source.set(JobStatus.FAILED, mapOf("code" to "edit_conflict"))
        h.follower.follow("doc-1", "job-1")
        runCurrent()

        assertEquals(TrimJobState.Conflict, h.state)
    }

    @Test
    fun `a finished copy hands over the new document`() = runTest {
        val h = Harness(this)
        h.source.set(JobStatus.COMPLETE, mapOf("newDocumentId" to "copy-9"))
        h.follower.follow("doc-1", "job-1")
        runCurrent()

        assertEquals(TrimJobState.Copied("copy-9"), h.state)
    }

    @Test
    fun `a job that finished before the app looked is settled by the first look`() = runTest {
        val h = Harness(this)
        h.source.set(JobStatus.COMPLETE)
        h.follower.follow("doc-1", "job-1")
        runCurrent()

        assertNull(h.state)
        assertEquals(1, h.source.looks.size)
    }

    @Test
    fun `a job the server no longer has or that was skipped ends quietly with a reload`() = runTest {
        val h = Harness(this)
        h.source.job = null
        h.follower.follow("doc-1", "job-1")
        runCurrent()

        assertNull(h.state)
        assertEquals(listOf("doc-1"), h.source.reloaded)
    }

    @Test
    fun `following the same job again does not start a second look`() = runTest {
        val h = Harness(this)
        h.source.set(JobStatus.PROCESSING)
        h.follower.follow("doc-1", "job-1")
        runCurrent()
        h.follower.follow("doc-1", "job-1")
        runCurrent()

        assertEquals(1, h.source.looks.size)
    }

    @Test
    fun `a new process picks the job up again from the document's edit_job`() = runTest {
        val first = Harness(this)
        first.source.set(JobStatus.PROCESSING)
        first.follower.follow("doc-1", "job-1")
        runCurrent()

        // The process dies and the job finishes meanwhile; the next process sees edit_job on the detail.
        val second = Harness(this)
        second.source.set(JobStatus.COMPLETE)
        assertNull(second.state)
        second.follower.follow("doc-1", "job-1")
        runCurrent()

        assertEquals(listOf("doc-1"), second.source.reloaded)
        assertNull(second.state)
    }

    @Test
    fun `it only polls while the socket is down and the app is in the foreground`() = runTest {
        val h = Harness(this)
        h.source.set(JobStatus.PROCESSING)
        h.follower.follow("doc-1", "job-1")
        runCurrent()
        assertEquals(1, h.source.looks.size)

        advanceTimeBy(30.seconds)
        assertEquals("connected: no polling", 1, h.source.looks.size)

        h.events.connectedState.value = false
        runCurrent()
        advanceTimeBy(11.seconds)
        assertEquals("socket down: polls every 5 s", 3, h.source.looks.size)

        h.events.foregroundState.value = false
        runCurrent()
        advanceTimeBy(30.seconds)
        assertEquals("backgrounded: no polling", 3, h.source.looks.size)
    }

    @Test
    fun `polling finds a job that finished while the socket was down`() = runTest {
        val h = Harness(this)
        h.source.set(JobStatus.PROCESSING)
        h.events.connectedState.value = false
        h.follower.follow("doc-1", "job-1")
        runCurrent()

        h.source.set(JobStatus.COMPLETE)
        advanceTimeBy(6.seconds)

        assertNull(h.state)
        assertEquals(listOf("doc-1"), h.source.reloaded)
    }

    @Test
    fun `a reconnect looks again`() = runTest {
        val h = Harness(this)
        h.source.set(JobStatus.PROCESSING)
        h.events.connectedState.value = false
        h.follower.follow("doc-1", "job-1")
        runCurrent()

        h.source.set(JobStatus.COMPLETE)
        h.events.connectedState.value = true
        runCurrent()

        assertNull(h.state)
    }

    @Test
    fun `an unreachable server keeps the job pending`() = runTest {
        val h = Harness(this)
        h.source.reachable = false
        h.follower.follow("doc-1", "job-1")
        runCurrent()

        assertEquals(TrimJobState.Pending("job-1"), h.state)
        assertTrue(h.source.reloaded.isEmpty())
    }

    @Test
    fun `dismiss clears a shown failure but not a running job`() = runTest {
        val h = Harness(this)
        h.source.set(JobStatus.FAILED)
        h.follower.follow("doc-1", "job-1")
        runCurrent()
        h.follower.dismiss("doc-1")
        assertNull(h.state)

        h.source.set(JobStatus.PROCESSING)
        h.follower.follow("doc-1", "job-2")
        runCurrent()
        h.follower.dismiss("doc-1")
        assertEquals(TrimJobState.Pending("job-2"), h.state)
    }

    @Test
    fun `a viewer that sees no trim running settles a job whose event was lost`() = runTest {
        val h = Harness(this)
        h.source.set(JobStatus.PROCESSING)
        h.follower.follow("doc-1", "job-1")
        runCurrent()

        // The job ends, but the event never arrives: the socket is up and nothing else wakes the follower.
        h.source.set(JobStatus.COMPLETE)
        runCurrent()
        assertEquals(TrimJobState.Pending("job-1"), h.state)

        h.follower.recheck("doc-1")
        runCurrent()

        assertNull(h.state)
        assertEquals(listOf("doc-1"), h.source.reloaded)
    }

    @Test
    fun `a recheck of a job still running keeps it pending, and of an unfollowed document does nothing`() = runTest {
        val h = Harness(this)
        h.follower.recheck("doc-1")
        runCurrent()
        assertTrue(h.source.looks.isEmpty())

        h.source.set(JobStatus.PROCESSING)
        h.follower.follow("doc-1", "job-1")
        runCurrent()
        h.follower.recheck("doc-1")
        runCurrent()

        assertEquals(2, h.source.looks.size)
        assertEquals(TrimJobState.Pending("job-1"), h.state)
    }

    @Test
    fun `an outcome nobody showed is dropped once it is stale, a fresh one and a running job stay`() = runTest {
        val h = Harness(this)
        h.source.set(JobStatus.FAILED)
        h.follower.follow("doc-1", "job-1")
        runCurrent()
        h.clock = TrimJobFollower.OUTCOME_LIFETIME_MS - 1
        h.follower.dismissStale()
        assertEquals(TrimJobState.Failed, h.state)

        h.clock = TrimJobFollower.OUTCOME_LIFETIME_MS + 1
        h.source.set(JobStatus.PROCESSING)
        h.follower.follow("doc-2", "job-2")
        runCurrent()
        h.follower.dismissStale()

        assertNull(h.state)
        assertEquals(TrimJobState.Pending("job-2"), h.follower.states.value["doc-2"])
    }
}
