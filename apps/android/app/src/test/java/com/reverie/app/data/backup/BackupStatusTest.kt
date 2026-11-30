package com.reverie.app.data.backup

import com.reverie.app.data.local.entity.BackupRetryEntity
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.launchIn
import kotlinx.coroutines.flow.onEach
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.UnconfinedTestDispatcher
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.Assert.assertEquals
import org.junit.Test

class BackupStatusTest {

    private val ready = BackupSettings(enabled = true, bucketIds = setOf(1L), addedAfter = INCLUDE_EXISTING)

    private fun photo(id: Long, bucket: Long = 1L) = BackupMedia(id, "$id.jpg", "image/jpeg", 1, bucket)

    /** What the phone says, changeable while the status is being watched. */
    private inner class Phone {
        val settings = MutableStateFlow(ready)
        val isRunning = MutableStateFlow(false)
        val uploaded = MutableStateFlow(listOf(1L))
        val checks = MutableStateFlow(0)
        val isMetered = MutableStateFlow(false)
        val retries = MutableStateFlow(emptyList<BackupRetryEntity>())
        val tally = MutableStateFlow(BackupTally())
        val progress = MutableStateFlow<BackupProgress?>(null)
        var now = 10_000L
        var access = MediaAccess.Full
        var photos = listOf(photo(1))
        var reads = 0
        var isUnreadable = false
        val seen = mutableListOf<BackupStatus>()
        val status: BackupStatus get() = seen.last()
    }

    private fun TestScope.watch(arrange: Phone.() -> Unit = {}): Phone {
        val phone = Phone().apply(arrange)
        val signals = BackupSignals(
            settings = phone.settings,
            isRunning = phone.isRunning,
            isMetered = phone.isMetered,
            ledgerIds = phone.uploaded,
            retries = phone.retries,
            tally = phone.tally,
            progress = phone.progress,
            checks = phone.checks,
        )
        backupStatus(
            signals,
            access = { phone.access },
            loadMedia = {
                phone.reads++
                if (phone.isUnreadable) error("no media store")
                phone.photos
            },
            now = { phone.now },
        ).onEach { phone.seen += it }.launchIn(backgroundScope as CoroutineScope)
        return phone
    }

    @Test fun `everything chosen being uploaded is complete`() = runTest(UnconfinedTestDispatcher()) {
        val phone = watch { photos = listOf(photo(1), photo(2, bucket = 9L)) }

        assertEquals(BackupStatus.Complete, phone.status)
    }

    @Test fun `a new photo is waiting once the phone is looked at again`() = runTest(UnconfinedTestDispatcher()) {
        val phone = watch()
        phone.photos = listOf(photo(2), photo(1))

        phone.checks.value = 1

        assertEquals(BackupStatus.Waiting(1), phone.status)
    }

    @Test fun `photos left alone are not waiting`() = runTest(UnconfinedTestDispatcher()) {
        val phone = watch {
            settings.value = ready.copy(addedAfter = 100)
            photos = listOf(photo(3).copy(addedAt = 100), photo(2).copy(addedAt = 99), photo(1))
        }

        assertEquals(BackupStatus.Waiting(1), phone.status)
    }

    @Test fun `a run shows as running and its uploads as done`() = runTest(UnconfinedTestDispatcher()) {
        val phone = watch { photos = listOf(photo(2), photo(1)) }

        phone.isRunning.value = true
        assertEquals(BackupStatus.Running(), phone.status)

        phone.uploaded.value = listOf(1L, 2L)
        phone.isRunning.value = false
        assertEquals(BackupStatus.Complete, phone.status)
    }

    @Test fun `off and not set up are said without reading the photos`() = runTest(UnconfinedTestDispatcher()) {
        val phone = watch { settings.value = ready.copy(enabled = false) }
        assertEquals(BackupStatus.Off, phone.status)

        listOf(ready.copy(addedAfter = null), ready.copy(bucketIds = null), ready.copy(bucketIds = emptySet())).forEach {
            phone.settings.value = it
            assertEquals(BackupStatus.NotSetUp, phone.status)
        }
        assertEquals(0, phone.reads)
    }

    @Test fun `a failed run or partial access needs attention`() = runTest(UnconfinedTestDispatcher()) {
        val phone = watch { settings.value = ready.copy(lastError = "refused") }
        assertEquals(BackupStatus.NeedsAttention, phone.status)

        phone.access = MediaAccess.Limited
        phone.settings.value = ready

        assertEquals(BackupStatus.NeedsAttention, phone.status)
    }

    @Test fun `an album whose folder takes no uploads needs attention for as long as it points there`() =
        runTest(UnconfinedTestDispatcher()) {
            val blocked = ready.copy(folderId = "backup", albumProblems = mapOf(1L to AlbumBlock("backup", AlbumProblem.Locked)))
            val phone = watch { settings.value = blocked }
            assertEquals(BackupStatus.NeedsAttention, phone.status)

            phone.settings.value = blocked.copy(folderId = "another")
            assertEquals(BackupStatus.Complete, phone.status)

            phone.settings.value = blocked.copy(bucketIds = setOf(9L))
            assertEquals(BackupStatus.Complete, phone.status)
        }

    @Test fun `albums that appeared on the phone need attention until the user has answered`() =
        runTest(UnconfinedTestDispatcher()) {
            val phone = watch { settings.value = ready.copy(knownAlbums = setOf(1L)) }
            assertEquals(BackupStatus.Complete, phone.status)

            phone.photos = listOf(photo(3, bucket = 3L), photo(2, bucket = 2L), photo(1))
            phone.checks.value = 1
            assertEquals(BackupStatus.NewAlbums(2), phone.status)

            phone.settings.value = ready.copy(knownAlbums = setOf(1L, 2L))
            assertEquals(BackupStatus.NewAlbums(1), phone.status)

            phone.settings.value = ready.copy(knownAlbums = setOf(1L, 2L, 3L))
            assertEquals(BackupStatus.Complete, phone.status)
        }

    @Test fun `a new album is said ahead of files waiting, and a failed run ahead of both`() =
        runTest(UnconfinedTestDispatcher()) {
            val seen = ready.copy(knownAlbums = setOf(1L))
            val phone = watch {
                settings.value = seen
                photos = listOf(photo(3, bucket = 2L), photo(2), photo(1))
            }
            assertEquals(BackupStatus.NewAlbums(1), phone.status)

            phone.settings.value = seen.copy(lastError = "refused")
            assertEquals(BackupStatus.NeedsAttention, phone.status)
        }

    @Test fun `photos that cannot be read are not called backed up`() = runTest(UnconfinedTestDispatcher()) {
        val phone = watch { isUnreadable = true }

        assertEquals(BackupStatus.Unknown, phone.status)

        phone.settings.value = ready.copy(lastError = "refused")
        assertEquals(BackupStatus.NeedsAttention, phone.status)
    }

    @Test fun `a run's progress is passed on as it changes, without reading the photos`() =
        runTest(UnconfinedTestDispatcher()) {
            val phone = watch { isRunning.value = true }
            val progress = BackupProgress(BackupTally(uploaded = 1), total = 2, current = CurrentUpload("2.jpg", 10))

            phone.progress.value = progress
            assertEquals(BackupStatus.Running(progress), phone.status)

            phone.progress.value = progress.copy(current = CurrentUpload("2.jpg", 90))
            assertEquals(BackupStatus.Running(phone.progress.value), phone.status)
            assertEquals(0, phone.reads)
        }

    @Test fun `progress left over says nothing once no run is going`() = runTest(UnconfinedTestDispatcher()) {
        val phone = watch { progress.value = BackupProgress(BackupTally(uploaded = 1), total = 2) }

        assertEquals(BackupStatus.Complete, phone.status)
    }

    @Test fun `files held back for Wi-Fi are said to be waiting for it, with how far the backup got`() =
        runTest(UnconfinedTestDispatcher()) {
            val phone = watch {
                isMetered.value = true
                tally.value = BackupTally(uploaded = 1)
                photos = listOf(photo(3), photo(2), photo(1))
            }

            assertEquals(BackupStatus.Paused(PauseReason.Wifi, BackupCount(done = 1, total = 3)), phone.status)

            phone.isMetered.value = false
            assertEquals(BackupStatus.Waiting(2), phone.status)
        }

    @Test fun `a metered network holds nothing back when mobile data is allowed, or nothing is left`() =
        runTest(UnconfinedTestDispatcher()) {
            val phone = watch { isMetered.value = true }
            assertEquals(BackupStatus.Complete, phone.status)

            phone.photos = listOf(photo(2), photo(1))
            phone.settings.value = ready.copy(wifiOnly = false)
            assertEquals(BackupStatus.Waiting(1), phone.status)
        }

    @Test fun `a wait the server asked for is said with when it ends, ahead of the error it left`() =
        runTest(UnconfinedTestDispatcher()) {
            val waiting = ready.copy(lastError = "slow down", serverWait = ServerWait(since = 8_000, lengthMs = 60_000))
            val phone = watch {
                settings.value = waiting
                photos = listOf(photo(2), photo(1))
            }

            assertEquals(
                BackupStatus.Paused(PauseReason.ServerBusy(resumesAt = 68_000), BackupCount(done = 0, total = 1)),
                phone.status,
            )

            phone.now = 68_000
            phone.checks.value = 1
            assertEquals(BackupStatus.NeedsAttention, phone.status)
        }

    @Test fun `the server's wait running out is said with nothing else changing`() =
        runTest(UnconfinedTestDispatcher()) {
            val phone = watch {
                settings.value = ready.copy(serverWait = ServerWait(since = 10_000, lengthMs = 60_000))
                photos = listOf(photo(2), photo(1))
            }

            phone.now = 70_000
            advanceTimeBy(60_000)
            runCurrent()

            assertEquals(BackupStatus.Waiting(1), phone.status)
        }

    @Test fun `being off Wi-Fi is said ahead of the server's wait`() = runTest(UnconfinedTestDispatcher()) {
        val phone = watch {
            settings.value = ready.copy(serverWait = ServerWait(since = 8_000, lengthMs = 60_000))
            isMetered.value = true
            photos = listOf(photo(2), photo(1))
        }

        assertEquals(PauseReason.Wifi, (phone.status as BackupStatus.Paused).reason)
    }

    @Test fun `videos only the open app can finish are said once nothing else is left`() =
        runTest(UnconfinedTestDispatcher()) {
            val parked = BackupRetryEntity(mediaId = 2, failures = 0, cutOffs = CUT_OFF_PARKED, nextAttemptAt = 0, lastError = null)
            val phone = watch {
                retries.value = listOf(parked)
                photos = listOf(photo(3), photo(2), photo(1))
            }
            assertEquals(BackupStatus.Waiting(2), phone.status)

            phone.uploaded.value = listOf(1L, 3L)
            assertEquals(BackupStatus.Paused(PauseReason.LargeVideos(1)), phone.status)

            // Off Wi-Fi too: Wi-Fi alone would not finish it.
            phone.isMetered.value = true
            assertEquals(BackupStatus.Paused(PauseReason.LargeVideos(1)), phone.status)
        }
}
