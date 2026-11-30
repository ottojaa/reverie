package com.reverie.app.ui.components

import com.reverie.app.data.backup.BackupCount
import com.reverie.app.data.backup.BackupProgress
import com.reverie.app.data.backup.BackupStatus
import com.reverie.app.data.backup.BackupTally
import com.reverie.app.data.backup.CurrentUpload
import com.reverie.app.data.backup.PauseReason
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.time.ZoneOffset

class BackupLabelsTest {

    private val progress = BackupProgress(
        BackupTally(uploaded = 98, skipped = 44),
        total = 412,
        current = CurrentUpload("IMG_20261130_141233.jpg", 64),
    )

    @Test fun `a run's card says how far it is, what is going up and what became of the rest`() {
        assertEquals(
            BackupCardText(
                title = "Backing up",
                count = "142 of 412",
                fraction = 142f / 412,
                detail = "IMG_20261130_141233.jpg",
                detailEnd = " · 64%",
                outcomes = "98 uploaded · 44 already in Reverie",
            ),
            backupCard(BackupStatus.Running(progress)),
        )
    }

    @Test fun `between files the card says it is checking, with no percentage`() {
        val card = backupCard(BackupStatus.Running(progress.copy(current = null)))

        assertEquals("Checking files…", card?.detail)
        assertNull(card?.detailEnd)
    }

    @Test fun `only the counts that are not zero are listed`() {
        assertNull(outcomesLabel(BackupTally()))
        assertEquals("1 failed", outcomesLabel(BackupTally(failedIds = setOf(1L))))
        assertEquals("2 uploaded · 1 failed", outcomesLabel(BackupTally(uploaded = 2, failedIds = setOf(1L))))
    }

    @Test fun `a wait for Wi-Fi keeps the count and says what happens next`() {
        val card = backupCard(BackupStatus.Paused(PauseReason.Wifi, BackupCount(done = 142, total = 412)))

        assertEquals(
            BackupCardText(
                title = "Waiting for Wi-Fi",
                count = "142 of 412",
                fraction = 142f / 412,
                detail = "Carries on once you're on Wi-Fi",
                isPaused = true,
            ),
            card,
        )
    }

    @Test fun `a wait the server asked for says when it resumes`() {
        val at = 14 * 3_600_000L + 5 * 60_000
        val card = backupCard(BackupStatus.Paused(PauseReason.ServerBusy(at), BackupCount(1, 2)), ZoneOffset.UTC)

        assertEquals("Server asked to slow down", card?.title)
        assertEquals("Resumes at 14:05", card?.detail)
    }

    @Test fun `videos waiting for the open app have no count`() {
        val one = backupCard(BackupStatus.Paused(PauseReason.LargeVideos(1)))
        val two = backupCard(BackupStatus.Paused(PauseReason.LargeVideos(2)))

        assertEquals("1 large video needs the app open", one?.title)
        assertEquals("2 large videos need the app open", two?.title)
        assertEquals("Open backup settings and tap Back up now", two?.detail)
        assertNull(two?.count)
        assertNull(two?.fraction)
    }

    @Test fun `every other status stays one line`() {
        listOf(
            BackupStatus.Running(),
            BackupStatus.Running(BackupProgress(BackupTally(), total = 0)),
            BackupStatus.Complete,
            BackupStatus.Waiting(3),
            BackupStatus.NeedsAttention,
            BackupStatus.NewAlbums(1),
            BackupStatus.Off,
            BackupStatus.NotSetUp,
            BackupStatus.Unknown,
        ).forEach { assertNull(it.toString(), backupCard(it)) }
    }

    @Test fun `the one line names a run and a wait`() {
        assertEquals("Backing up…", backupLine(BackupStatus.Running(progress), total = 7))
        assertEquals("Waiting for Wi-Fi", backupLine(BackupStatus.Paused(PauseReason.Wifi), total = 7))
        assertEquals("Backup complete · 412 files", backupLine(BackupStatus.Complete, total = 412))
    }
}
