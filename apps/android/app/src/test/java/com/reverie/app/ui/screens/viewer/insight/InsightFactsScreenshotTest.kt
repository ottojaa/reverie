package com.reverie.app.ui.screens.viewer.insight

import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import com.reverie.app.data.api.model.DocumentDto
import com.reverie.app.data.api.model.DocumentPhotoMetadata
import com.reverie.app.data.api.model.JobStatus
import com.reverie.app.ui.snapshotThemes
import java.util.TimeZone
import org.junit.After
import org.junit.Rule
import org.junit.Test

/** The DETAILS card of a capture at 21:47 in Helsinki, on a phone there and on one in New York. */
class InsightFactsScreenshotTest {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5)

    private val deviceZone = TimeZone.getDefault()

    @After fun restoreZone() = TimeZone.setDefault(deviceZone)

    // Uploaded long ago: a recent upload gets a "3 days ago" that changes from one day to the next.
    private val photo = DocumentDto(
        id = "photo", file_path = "photo", file_hash = "photo", original_filename = "photo.jpg",
        mime_type = "image/jpeg", size_bytes = 3_500_000, width = 4000, height = 3000,
        ocr_status = JobStatus.COMPLETE, thumbnail_status = JobStatus.COMPLETE, llm_status = JobStatus.COMPLETE,
        is_private = false, created_at = "2026-09-01T10:00:00.000Z", updated_at = "2026-09-01T10:00:00.000Z",
        photo_metadata = DocumentPhotoMetadata(
            taken_at = "2026-11-27T21:47:26.000Z", taken_at_offset = "+02:00",
            camera_make = "Fujifilm", camera_model = "X100V", iso = 400, f_number = 2.0, exposure_time = 0.01,
        ),
    )

    /** Both zones are held to the same image, since a recorded clock must not depend on where the phone is. */
    @Test fun takenRow() {
        listOf("Europe/Helsinki", "America/New_York").forEach { snapshotIn(it, "taken", photo) }
    }

    /** A video that wrote its own clock and offset reads like a photo, in both zones. */
    @Test fun writtenClockVideoRow() {
        val video = video(takenAt = "2026-11-27T21:47:26.000Z", offset = "+02:00")

        listOf("Europe/Helsinki", "America/New_York").forEach { snapshotIn(it, "taken", video) }
    }

    /** A video that recorded only the UTC instant (19:47) reads in the phone's own zone. */
    @Test fun utcOnlyVideoRow() {
        val video = video(takenAt = "2026-11-27T19:47:26.000Z", offset = UTC_ONLY_OFFSET)

        snapshotIn("Europe/Helsinki", "helsinki", video)
        snapshotIn("America/New_York", "newYork", video)
    }

    private fun video(takenAt: String, offset: String) = photo.copy(
        id = "video", original_filename = "video.mp4", mime_type = "video/mp4",
        photo_metadata = DocumentPhotoMetadata(taken_at = takenAt, taken_at_offset = offset),
    )

    private fun snapshotIn(zone: String, state: String, document: DocumentDto) {
        TimeZone.setDefault(TimeZone.getTimeZone(zone))
        paparazzi.snapshotThemes(state) { Box(Modifier.padding(20.dp)) { InsightFactsSection(document) } }
    }
}
