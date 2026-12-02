package com.reverie.app.ui.screens.trimmer

import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.semantics.SemanticsActions
import androidx.compose.ui.test.ExperimentalTestApi
import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performKeyInput
import androidx.compose.ui.test.performSemanticsAction
import androidx.compose.ui.test.pressKey
import com.reverie.app.editor.video.OpenedVideo
import com.reverie.app.editor.video.TrimMath
import com.reverie.app.editor.video.TrimRange
import com.reverie.app.ui.theme.ReverieTheme
import com.reverie.app.ui.theme.ThemeMode
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The trimmer's controls, drawn from a state and used as a person would: taps, arrow keys and accessibility actions. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class, qualifiers = "w400dp-h900dp")
class TrimmerInteractionTest {
    @get:Rule
    val compose = createComposeRule()

    private val calls = mutableListOf<String>()

    private val actions = TrimmerActions(
        onCancel = { calls += "cancel" },
        onSave = { calls += "save" },
        onSaveCopy = { calls += "save copy" },
        onRevert = { calls += "revert" },
        onDialogDismiss = { calls += "dismiss" },
        onDiscard = { calls += "discard" },
        onConfirmRevert = { calls += "confirm revert" },
        onReload = { calls += "reload" },
    )

    private val duration = 60_000L

    private fun opened(edited: Boolean, range: TrimRange = TrimRange(0, duration)) = OpenedVideo(
        baseFileHash = "h", durationMs = duration, range = range, isEdited = edited, previewUrl = "", previewIsStream = false,
        filmstripVersion = "v", trimRunning = false,
    )

    private fun stateOf(video: OpenedVideo, range: TrimRange = video.range, dialog: TrimmerDialog? = null) =
        TrimmerUiState(load = TrimmerLoad.Ready, video = video, range = range, dialog = dialog)

    private fun show(state: TrimmerUiState, actions: TrimmerActions = this.actions) {
        compose.setContent {
            ReverieTheme(ThemeMode.DARK) { TrimmerContent(state, filmstrip = null, actions = actions, preview = {}) }
        }
    }

    private fun openMenu() = compose.onNodeWithContentDescription("More").performClick()

    @Test fun `cancel asks the screen to close`() {
        show(stateOf(opened(edited = false)))
        compose.onNodeWithText("Cancel").performClick()
        assertEquals(listOf("cancel"), calls)
    }

    @Test fun `an untouched video has nothing to save, as a copy or otherwise`() {
        show(stateOf(opened(edited = false)))
        compose.onNodeWithText("Save").assertIsNotEnabled()
        compose.onNodeWithContentDescription("More").assertIsNotEnabled()
    }

    @Test fun `once a handle has moved, save and save copy do their own thing`() {
        show(stateOf(opened(edited = false), TrimRange(5_000, duration)))
        compose.onNodeWithText("Save").assertIsEnabled().performClick()
        openMenu()
        compose.onNodeWithText("Save copy").performClick()
        assertEquals(listOf("save", "save copy"), calls)
    }

    @Test fun `the menu offers revert only for a video that was trimmed`() {
        show(stateOf(opened(edited = false), TrimRange(5_000, duration)))
        openMenu()
        compose.onNodeWithText("Save copy").assertIsDisplayed()
        compose.onAllNodesWithText("Revert to original").assertCountEquals(0)
    }

    @Test fun `revert in the menu asks to revert`() {
        show(stateOf(opened(edited = true, range = TrimRange(10_000, 20_000))))
        openMenu()
        compose.onNodeWithText("Revert to original").performClick()
        assertEquals(listOf("revert"), calls)
    }

    @Test fun `both handles at the ends of a trimmed video leave save on, as a revert`() {
        show(stateOf(opened(edited = true, range = TrimRange(10_000, 20_000)), TrimRange(0, duration)))
        compose.onNodeWithText("Save").assertIsEnabled()
        openMenu()
        compose.onNodeWithText("Save copy").assertIsNotEnabled()
    }

    @Test fun `the discard question offers keep trimming and discard, and each does its own thing`() {
        show(stateOf(opened(edited = false), TrimRange(5_000, duration), TrimmerDialog.Discard))
        compose.onNodeWithText("Discard your changes?").assertIsDisplayed()
        compose.onNodeWithText("Keep trimming").performClick()
        compose.onNodeWithText("Discard").performClick()
        assertEquals(listOf("dismiss", "discard"), calls)
    }

    @Test fun `the revert question says what is lost, and confirming reverts`() {
        show(stateOf(opened(edited = true, range = TrimRange(10_000, 20_000)), dialog = TrimmerDialog.Revert))
        compose.onNodeWithText("Revert to the original?").assertIsDisplayed()
        compose.onNodeWithText("Revert").performClick()
        assertEquals(listOf("confirm revert"), calls)
    }

    @Test fun `a video changed elsewhere says so, and reload starts again`() {
        show(stateOf(opened(edited = false), TrimRange(5_000, duration), TrimmerDialog.Conflict))
        compose.onNodeWithText("This video changed elsewhere").assertIsDisplayed()
        compose.onNodeWithText("Reload").performClick()
        assertEquals(listOf("reload"), calls)
    }

    @Test fun `a failed save shows the reason`() {
        show(stateOf(opened(edited = false), TrimRange(5_000, duration), TrimmerDialog.Problem("The server could not be reached.")))
        compose.onNodeWithText("The server could not be reached.").assertIsDisplayed()
    }

    /** The screen's own bookkeeping, standing in for the view model: a move goes through the same clamping. */
    private fun showMoving(start: Long, end: Long) {
        compose.setContent {
            var range by remember { mutableStateOf(TrimRange(start, end)) }
            val state = stateOf(opened(edited = false), range)
            val moving = actions.copy(
                onStartMoved = { range = TrimMath.moveStart(range, it, duration) },
                onEndMoved = { range = TrimMath.moveEnd(range, it, duration) },
            )
            ReverieTheme(ThemeMode.DARK) { TrimmerContent(state, filmstrip = null, actions = moving, preview = {}) }
        }
    }

    @OptIn(ExperimentalTestApi::class)
    @Test fun `the arrow keys move a handle by a tenth of a second`() {
        showMoving(start = 10_000, end = 40_000)
        compose.onNodeWithText("0:10.0 – 0:40.0").assertIsDisplayed()

        val start = compose.onNodeWithContentDescription("Start of the kept part")
        start.performSemanticsAction(SemanticsActions.RequestFocus)
        start.performKeyInput { pressKey(Key.DirectionRight) }
        compose.onNodeWithText("0:10.1 – 0:40.0").assertIsDisplayed()

        val end = compose.onNodeWithContentDescription("End of the kept part")
        end.performSemanticsAction(SemanticsActions.RequestFocus)
        end.performKeyInput { pressKey(Key.DirectionLeft) }
        compose.onNodeWithText("0:10.1 – 0:39.9").assertIsDisplayed()
        compose.onNodeWithText("0:29.8 of 1:00.0").assertIsDisplayed()
    }

    @Test fun `an accessibility action sets a handle, and it cannot cross the other one`() {
        showMoving(start = 10_000, end = 40_000)
        compose.onNodeWithContentDescription("Start of the kept part")
            .performSemanticsAction(SemanticsActions.SetProgress) { it(20_000f) }
        compose.onNodeWithText("0:20.0 – 0:40.0").assertIsDisplayed()

        compose.onNodeWithContentDescription("Start of the kept part")
            .performSemanticsAction(SemanticsActions.SetProgress) { it(55_000f) }
        compose.onNodeWithText("0:39.0 – 0:40.0").assertIsDisplayed()
    }
}
