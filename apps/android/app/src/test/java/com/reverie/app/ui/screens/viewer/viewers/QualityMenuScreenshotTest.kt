package com.reverie.app.ui.screens.viewer.viewers

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import com.android.ide.common.rendering.api.SessionParams
import com.reverie.app.ui.snapshotThemes
import org.junit.Rule
import org.junit.Test

class QualityMenuScreenshotTest {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5, renderingMode = SessionParams.RenderingMode.SHRINK)

    // The menu's entries outside their popup, which a snapshot does not capture.
    @Test fun originalSelected() =
        paparazzi.snapshotThemes("originalselected") {
            Surface(color = MaterialTheme.colorScheme.surface) {
                Column(
                    Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                    horizontalAlignment = Alignment.End,
                ) {
                    QualityMenuButton(
                        rungs = listOf(1080, 720, 480),
                        choice = QualityChoice.Original,
                        playingLabel = null,
                        expanded = false,
                        onExpandedChange = {},
                        onSelect = {},
                    )
                    Surface(color = MaterialTheme.colorScheme.surfaceContainer, shape = MaterialTheme.shapes.extraSmall) {
                        Column(Modifier.width(200.dp).padding(vertical = 8.dp)) {
                            QualityItems(listOf(1080, 720, 480), QualityChoice.Original, onSelect = {})
                        }
                    }
                    OriginalUnplayableNotice(onDismiss = {})
                }
            }
        }
}
