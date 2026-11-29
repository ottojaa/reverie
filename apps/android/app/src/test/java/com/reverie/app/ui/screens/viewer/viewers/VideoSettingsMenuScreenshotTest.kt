package com.reverie.app.ui.screens.viewer.viewers

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import com.android.ide.common.rendering.api.SessionParams
import com.reverie.app.ui.snapshotThemes
import org.junit.Rule
import org.junit.Test

class VideoSettingsMenuScreenshotTest {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5, renderingMode = SessionParams.RenderingMode.SHRINK)

    private val quality =
        toQualitySetting(listOf(1080, 720, 480), QualityChoice.Auto, "720p", onSelect = {})

    // The menu's entries outside their popup, which a snapshot does not capture.
    @Test fun menu() =
        paparazzi.snapshotThemes("menu") {
            Surface(color = MaterialTheme.colorScheme.surface) {
                Column(
                    Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    horizontalAlignment = Alignment.End,
                ) {
                    Popup { SettingItems(listOf(quality, toSpeedSetting(1f, onSelect = {})), onOpen = {}) }
                    Popup { OptionItems(quality.options, onPick = {}) }
                    OriginalUnplayableNotice(onDismiss = {})
                }
            }
        }

    @Composable
    private fun Popup(items: @Composable () -> Unit) {
        Surface(color = MaterialTheme.colorScheme.surfaceContainer, shape = MaterialTheme.shapes.extraSmall) {
            Column(Modifier.width(200.dp).padding(vertical = 8.dp)) { items() }
        }
    }
}
