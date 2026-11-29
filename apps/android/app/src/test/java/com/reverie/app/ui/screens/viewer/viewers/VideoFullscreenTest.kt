package com.reverie.app.ui.screens.viewer.viewers

import android.content.pm.ActivityInfo
import android.view.WindowInsets
import androidx.activity.ComponentActivity
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** Two video pages sharing the window, as the viewer's pager composes them: the one watched and a neighbour. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class)
class VideoFullscreenTest {
    @get:Rule
    val compose = createAndroidComposeRule<ComponentActivity>()

    private var watchedShown by mutableStateOf(true)
    private var watchedActive by mutableStateOf(true)
    private var neighbourShown by mutableStateOf(false)
    private lateinit var watched: MutableState<Boolean>

    @Before
    fun compose() {
        // Robolectric carries the bars' visibility over from one test's window to the next.
        compose.runOnUiThread {
            compose.activity.window.insetsController?.show(WindowInsets.Type.systemBars())
        }
        compose.setContent {
            if (watchedShown) watched = rememberVideoFullscreen(active = watchedActive)
            if (neighbourShown) rememberVideoFullscreen(active = false)
        }
    }

    private fun change(block: () -> Unit) {
        compose.runOnUiThread(block)
        compose.waitForIdle()
    }

    private fun assertBarsHidden(hidden: Boolean) {
        val insets = compose.activity.window.decorView.rootWindowInsets
        assertEquals("status bar hidden", hidden, !insets.isVisible(WindowInsets.Type.statusBars()))
        assertEquals("navigation bar hidden", hidden, !insets.isVisible(WindowInsets.Type.navigationBars()))
    }

    @Test
    fun `fullscreen hides the bars and leaving it brings them back`() {
        assertBarsHidden(false)

        change { watched.value = true }
        assertBarsHidden(true)

        change { watched.value = false }
        assertBarsHidden(false)
    }

    @Test
    fun `fullscreen leaves the orientation to the phone`() {
        change { watched.value = true }
        assertEquals(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED, compose.activity.requestedOrientation)

        change { watched.value = false }
        assertEquals(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED, compose.activity.requestedOrientation)
    }

    @Test
    fun `a neighbour page coming and going leaves the bars hidden`() {
        change { watched.value = true }

        change { neighbourShown = true }
        assertBarsHidden(true)

        change { neighbourShown = false }
        assertBarsHidden(true)
    }

    @Test
    fun `a page swiped away from leaves fullscreen`() {
        change { watched.value = true }

        change { watchedActive = false }
        assertBarsHidden(false)
        assertFalse(watched.value)

        change { watchedActive = true }
        assertBarsHidden(false)
    }

    @Test
    fun `removing the fullscreen page brings the bars back`() {
        change { watched.value = true }
        assertTrue(watched.value)

        change { watchedShown = false }
        assertBarsHidden(false)
    }
}
