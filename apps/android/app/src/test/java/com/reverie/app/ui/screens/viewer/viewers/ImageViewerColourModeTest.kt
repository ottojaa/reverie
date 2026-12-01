package com.reverie.app.ui.screens.viewer.viewers

import android.content.pm.ActivityInfo
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import androidx.activity.ComponentActivity
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.performClick
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.annotation.Implementation
import org.robolectric.annotation.Implements
import org.robolectric.shadows.ShadowNativeBitmap

private const val PHOTO_WIDTH = 400
private const val PHOTO_HEIGHT = 300
private const val DECODE_TIMEOUT_MS = 10_000L

/**
 * An HDR window colour mode changes how the whole screen looks, the viewer's background included,
 * so showing a photo must leave the window's mode alone. Screenshots of the Compose tree cannot see
 * it: only the window knows.
 */
@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(
    sdk = [34],
    application = android.app.Application::class,
    qualifiers = "w400dp-h800dp",
    shadows = [UltraHdrBitmapShadow::class],
)
class ImageViewerColourModeTest {

    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    @get:Rule
    val folder = TemporaryFolder()

    @Test
    fun `an Ultra HDR photo leaves the window's colour mode alone, also after a tap`() {
        val photo = jpeg()
        var displayed = false
        var taps = 0
        compose.setContent {
            ImageViewer(
                documentId = "photo",
                contentSize = Size(PHOTO_WIDTH.toFloat(), PHOTO_HEIGHT.toFloat()),
                // No thumbnail layer, so "content visible" means the original itself is on screen.
                hasThumbnail = false,
                contentDescription = "Photo",
                loadFile = { photo },
                onTap = { taps++ },
                onContentVisible = { displayed = true },
            )
        }

        compose.waitUntil(DECODE_TIMEOUT_MS) { displayed }
        compose.waitForIdle()
        assertEquals(ActivityInfo.COLOR_MODE_DEFAULT, compose.activity.window.colorMode)

        compose.onNodeWithContentDescription("Photo").performClick()
        compose.waitUntil(DECODE_TIMEOUT_MS) { taps == 1 }
        compose.waitForIdle()
        assertEquals(ActivityInfo.COLOR_MODE_DEFAULT, compose.activity.window.colorMode)
    }

    private fun jpeg() = folder.newFile("photo.jpg").also { file ->
        val photo = Bitmap.createBitmap(PHOTO_WIDTH, PHOTO_HEIGHT, Bitmap.Config.ARGB_8888)
        photo.eraseColor(Color.GRAY)
        file.outputStream().use { photo.compress(Bitmap.CompressFormat.JPEG, 90, it) }
        // Guards the premise: without the stand-in below this test could not fail.
        assertTrue(BitmapFactory.decodeFile(file.path).hasGainmap())
    }
}

/**
 * Makes every decoded bitmap report a gain map, as an Ultra HDR photo from a phone camera does.
 * Robolectric's JPEG codec drops gain maps, so no file made here can carry one.
 */
@Implements(value = Bitmap::class, minSdk = 34, isInAndroidSdk = false, callNativeMethodsByDefault = true)
class UltraHdrBitmapShadow : ShadowNativeBitmap() {
    @Implementation
    override fun hasGainmap(): Boolean = true
}
