package com.reverie.app.ui.screens.trimmer

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import android.graphics.Bitmap
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalInspectionMode
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import com.android.resources.Density
import com.reverie.app.editor.video.OpenedVideo
import com.reverie.app.editor.video.TrimRange
import com.reverie.app.ui.screens.document.TrimmingOverlay
import com.reverie.app.ui.theme.ReverieTheme
import com.reverie.app.ui.theme.ThemeMode
import org.junit.Rule
import org.junit.Test
import kotlin.math.sin

/** The trimmer on a phone: a made-up clip, its frames, and the handles where a trim would leave them. */
class TrimmerScreenshotTest {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5)

    @Test fun unedited() = paparazzi.snapshotTrimmer(edited = false, range = TrimRange(0, LONG_MS))

    // A reopened trim: the handles sit where the saved trim is, so there is nothing to save.
    @Test fun editedReopened() = TrimRange(754_300, 1_241_800).let { saved ->
        paparazzi.snapshotTrimmer(edited = true, range = saved, opened = saved)
    }

    @Test fun savedStateWhileSaving() = paparazzi.snapshotTrimmer(edited = true, range = TrimRange(754_300, 1_241_800), saving = true)

    @Test fun couldNotSave() = paparazzi.snapshotTrimmer(
        edited = true, range = TrimRange(754_300, 1_241_800), dialog = TrimmerDialog.Problem("The server could not be reached."),
    )

    @Test fun changedElsewhere() = paparazzi.snapshotTrimmer(
        edited = false, range = TrimRange(30_000, 90_000), dialog = TrimmerDialog.Conflict,
    )

    @Test fun trimmingInTheViewer() = paparazzi.snapshot {
        Dark { Box(Modifier.fillMaxSize()) { Frame(); TrimmingOverlay(Modifier.fillMaxSize()) } }
    }
}

/** The same screens on the narrowest phone the app supports. */
class TrimmerNarrowScreenshotTest {
    @get:Rule
    val paparazzi = Paparazzi(
        deviceConfig = DeviceConfig.PIXEL_5.copy(screenWidth = 640, screenHeight = 1136, xdpi = 320, ydpi = 320, density = Density.XHIGH),
    )

    @Test fun editedNarrow() = paparazzi.snapshotTrimmer(edited = true, range = TrimRange(754_300, 1_241_800))
}

/** The same screen with the system's text size turned up. */
class TrimmerLargeTextScreenshotTest {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5.copy(fontScale = 1.3f))

    @Test fun editedLargeText() = paparazzi.snapshotTrimmer(edited = true, range = TrimRange(754_300, 1_241_800))
}

/** A 30-minute original, as long as the times can get in practice. */
private const val LONG_MS = 1_800_200L

private fun video(edited: Boolean, opened: TrimRange) = OpenedVideo(
    baseFileHash = "h", durationMs = LONG_MS, range = opened, isEdited = edited, previewUrl = "", previewIsStream = false,
    filmstripVersion = "v", trimRunning = false,
)

private fun Paparazzi.snapshotTrimmer(
    edited: Boolean,
    range: TrimRange,
    opened: TrimRange = TrimRange(0, LONG_MS),
    saving: Boolean = false,
    dialog: TrimmerDialog? = null,
) {
    val state = TrimmerUiState(load = TrimmerLoad.Ready, video = video(edited, opened), range = range, saving = saving, dialog = dialog)
    snapshot {
        Dark {
            TrimmerContent(state, filmstrip = strip(), actions = TrimmerActions(), preview = { modifier ->
                Box(modifier, contentAlignment = Alignment.Center) {
                    Frame()
                    PlayButton(playing = false) {}
                }
            })
        }
    }
}

@Composable
private fun Frame() = Image(toBitmap(frame(960, 540, 0), 960, 540), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)

/** Ten frames side by side, each a different moment of the same scene, in the order the server sends them. */
private fun strip(): ImageBitmap {
    val cell = 96
    val height = 96
    val pixels = IntArray(cell * FRAMES * height)
    for (i in 0 until FRAMES) {
        val frame = frame(cell, height, i)
        for (y in 0 until height) for (x in 0 until cell) pixels[y * cell * FRAMES + i * cell + x] = frame[y * cell + x]
    }
    return toBitmap(pixels, cell * FRAMES, height)
}

private const val FRAMES = 10

/** A sky going orange, a sun that moves across it with [moment], and hills. */
private fun frame(width: Int, height: Int, moment: Int): IntArray {
    val pixels = IntArray(width * height)
    val horizon = height * 0.62
    val sunX = width * (0.1 + 0.08 * moment)
    for (y in 0 until height) for (x in 0 until width) {
        val hill = horizon + height * 0.05 * sin(x * 12.0 / width + moment)
        val sun = Math.hypot(x - sunX, y - height * 0.35) < height * 0.08
        pixels[y * width + x] = when {
            y > hill -> rgb(50, 95 + moment * 4, 60)
            sun -> rgb(255, 238, 190)
            else -> {
                val t = y / horizon
                rgb((92 + 150 * t).toInt(), (150 + 60 * t).toInt(), (225 - 40 * t).toInt())
            }
        }
    }
    return pixels
}

private fun toBitmap(pixels: IntArray, width: Int, height: Int): ImageBitmap =
    Bitmap.createBitmap(pixels, width, height, Bitmap.Config.ARGB_8888).asImageBitmap()

private fun rgb(r: Int, g: Int, b: Int) = (0xFF shl 24) or (r.coerceIn(0, 255) shl 16) or (g.coerceIn(0, 255) shl 8) or b.coerceIn(0, 255)

@Composable
private fun Dark(content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalInspectionMode provides true) { ReverieTheme(ThemeMode.DARK, content = content) }
}
