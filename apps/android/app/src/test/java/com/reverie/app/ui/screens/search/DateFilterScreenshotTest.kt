package com.reverie.app.ui.screens.search

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import com.android.ide.common.rendering.api.SessionParams
import com.reverie.app.ui.snapshotThemes
import org.junit.Rule
import org.junit.Test

/** The date sheet's content, as opened from a pill holding a value that is no preset. */
class DateFilterScreenshotTest {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5, renderingMode = SessionParams.RenderingMode.SHRINK)

    @Test fun documentDate() {
        paparazzi.snapshotThemes("documentDate") {
            Surface(color = MaterialTheme.colorScheme.surfaceContainerLow) {
                DateFilterContent(uploadedValue = null, dateValue = "2026-10-01..2026-10-31", onSet = { _, _ -> })
            }
        }
    }
}
