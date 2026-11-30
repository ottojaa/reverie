package com.reverie.app.data.backup

import com.reverie.app.data.api.ReverieApiException
import com.reverie.app.data.api.model.TrashContent
import kotlinx.coroutines.CompletableDeferred
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.toList
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

@OptIn(ExperimentalCoroutinesApi::class)
class BackupProgressTest {
    @get:Rule
    val files = TemporaryFolder()

    private var clock = 1_000_000L
    private val dao = FakeDao()
    private val source = FakeSource(List(5) { media(it + 1L) })
    private val transport = FakeTransport { clock += it }
    private lateinit var settings: BackupSettingsRepository
    private lateinit var monitor: BackupProgressMonitor

    /** What was on show as each file's upload reached the server. */
    private val shown = mutableMapOf<Long, BackupProgress?>()

    private fun TestScope.setUp() {
        settings = settingsRepository(files)
        monitor = BackupProgressMonitor(settings)
        transport.onUpload = { shown[it.id] = monitor.progress.first() }
    }

    /** One pass by a runner of its own, as after the process was restarted. */
    private suspend fun pass(budgetMs: Long = 60_000): PassEnd {
        monitor = BackupProgressMonitor(settings)
        val runner = BackupRunner(
            source, transport, dao, BackupFolders(settings, transport), settings, progress = monitor,
        ) { clock }
        val config = BackupConfig(setOf(1), INCLUDE_EXISTING)
        return runner.run(BackupRequest(config, budgetMs, parallelUploads = 1) { false }).end
    }

    private fun showing(id: Long, tally: BackupTally, total: Int) =
        BackupProgress(tally, total, CurrentUpload("IMG_$id.jpg"))

    @Test fun `a backup taking several passes counts on from the last one`() = runTest {
        setUp()
        transport.uploadCost = 400

        assertEquals(PassEnd.OutOfTime, pass(budgetMs = 1_000))
        assertEquals(showing(1, BackupTally(), total = 5), shown[1])
        assertEquals(BackupTally(uploaded = 3), settings.tally.first())
        // Between passes the count stays, with nothing going up.
        assertEquals(BackupProgress(BackupTally(uploaded = 3), total = 5), monitor.progress.first())

        assertEquals(PassEnd.Completed, pass())
        assertEquals(showing(4, BackupTally(uploaded = 3), total = 5), shown[4])
        assertEquals(showing(5, BackupTally(uploaded = 4), total = 5), shown[5])
    }

    @Test fun `a finished backup leaves nothing behind, so the next one starts from zero`() = runTest {
        setUp()
        pass()
        assertEquals(BackupTally(), settings.tally.first())
        assertNull(monitor.progress.first())

        source.items = source.items + media(6)
        pass()

        assertEquals(showing(6, BackupTally(), total = 1), shown[6])
    }

    @Test fun `files the library had and files that failed are counted, and a failed one stays in the total`() =
        runTest {
            setUp()
            transport.known["h1"] = TrashContent
            val record = transport.onUpload
            transport.onUpload = {
                record(it)
                if (it.id == 2L) throw ReverieApiException.Http(400, "bad", "Bad file")
            }
            transport.uploadCost = 600

            assertEquals(PassEnd.OutOfTime, pass(budgetMs = 1_000))
            val tally = BackupTally(uploaded = 2, skipped = 1, failedIds = setOf(2L))
            assertEquals(tally, settings.tally.first())

            pass()

            assertEquals(showing(5, tally, total = 5), shown[5])
        }

    @Test fun `the bytes of the file going up show as a percentage`() = runTest {
        setUp()
        source.items = listOf(media(1))
        val percents = mutableListOf<Int?>()
        transport.sentSteps = listOf(0L, 640L, 1_000L)
        transport.onSent = { percents += monitor.progress.first()?.current?.percent }

        pass()

        assertEquals(listOf(0, 64, 100), percents)
    }

    @Test fun `of uploads side by side the first to start is shown until it ends`() =
        runTest(UnconfinedTestDispatcher()) {
            setUp()
            val seen = mutableListOf<BackupProgress?>()
            backgroundScope.launch { monitor.progress.toList(seen) }
            monitor.queued(listOf(media(1), media(2)))
            val first = CompletableDeferred<Unit>()
            val second = CompletableDeferred<Unit>()

            launch { monitor.sending(media(1)) { first.await() } }
            launch {
                monitor.sending(media(2)) { onBytes ->
                    onBytes(500, 1_000)
                    second.await()
                }
            }
            runCurrent()
            assertEquals(CurrentUpload("IMG_1.jpg"), seen.last()?.current)

            first.complete(Unit)
            runCurrent()
            assertEquals(CurrentUpload("IMG_2.jpg", 50), seen.last()?.current)

            second.complete(Unit)
            runCurrent()
            assertNull(seen.last()?.current)
        }

    @Test fun `a file of unknown size has no percentage`() = runTest {
        setUp()
        monitor.queued(listOf(media(1)))

        monitor.sending(media(1)) { onBytes ->
            onBytes(500, 0)
            assertEquals(CurrentUpload("IMG_1.jpg"), monitor.progress.first()?.current)
        }
    }

    @Test fun `turning backup off or changing library drops the count`() = runTest {
        setUp()
        settings.updateTally { it.withUploaded(1) }
        settings.setEnabled(true)
        assertEquals(BackupTally(uploaded = 1), settings.tally.first())

        settings.setEnabled(false)
        assertEquals(BackupTally(), settings.tally.first())

        settings.updateTally { it.withUploaded(1) }
        settings.setLibraryKey("another")
        assertEquals(BackupTally(), settings.tally.first())
    }

    @Test fun `a count dropped between passes takes what was on show with it`() = runTest {
        setUp()
        transport.uploadCost = 600
        pass(budgetMs = 1_000)

        settings.setLibraryKey("another")

        assertNull(monitor.progress.first())
    }

    @Test fun `counting a file does not announce the settings again`() = runTest(UnconfinedTestDispatcher()) {
        setUp()
        val seen = mutableListOf<BackupSettings>()
        backgroundScope.launch { settings.settings.toList(seen) }
        runCurrent()

        settings.updateTally { it.withUploaded(1) }
        runCurrent()

        assertEquals(1, seen.size)
    }

    @Test fun `a file that gets through after failing is counted once`() {
        val failed = BackupTally(uploaded = 1).withFailed(7).withFailed(7)
        assertEquals(2, failed.done)

        assertEquals(BackupTally(uploaded = 2), failed.withUploaded(7))
        assertEquals(BackupTally(uploaded = 1, skipped = 1), failed.withSkipped(7))
    }

    @Test fun `the total is what is done and what is ahead, with a failed file among it counted once`() {
        val tally = BackupTally(uploaded = 2, failedIds = setOf(3L))

        assertEquals(BackupCount(done = 3, total = 5), tally.countWith(listOf(media(3), media(4), media(5))))
        assertEquals(BackupCount(done = 3, total = 3), tally.countWith(emptyList()))
    }
}
