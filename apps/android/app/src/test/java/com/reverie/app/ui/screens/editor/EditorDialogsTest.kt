package com.reverie.app.ui.screens.editor

import androidx.compose.ui.test.assertCountEquals
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.hasAnyAncestor
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.isDialog
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import com.reverie.app.editor.recipe.PhotoEditRecipe
import com.reverie.app.editor.save.SaveMode
import com.reverie.app.editor.save.SaveProgress
import com.reverie.app.editor.session.AdjustItem
import com.reverie.app.editor.session.EditHistory
import com.reverie.app.editor.session.RecipeEdits
import com.reverie.app.ui.theme.ReverieTheme
import com.reverie.app.ui.theme.ThemeMode
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** The questions and the menu of the editor, drawn from a state and answered by tapping, as a person would. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class, qualifiers = "w400dp-h900dp")
class EditorDialogsTest {
    @get:Rule
    val compose = createComposeRule()

    private val calls = mutableListOf<String>()

    private val actions = EditorActions(
        onCancel = { calls += "cancel" },
        onSave = { calls += "save ${it.name}" },
        onRevert = { calls += "revert" },
        onDialogDismiss = { calls += "dismiss" },
        onDiscard = { calls += "discard" },
        onConfirmRevert = { calls += "confirm revert" },
        onReload = { calls += "reload" },
        onCancelSave = { calls += "cancel save" },
    )

    private val edited = RecipeEdits.setAdjust(PhotoEditRecipe.NONE, AdjustItem.EXPOSURE, 20.0)

    /** [dirty]: the recipe differs from the one the editor opened with. [isEdited]: the server holds an edit. */
    private fun show(
        dirty: Boolean = true,
        isEdited: Boolean = false,
        dialog: EditorDialog? = null,
        work: WorkStatus? = null,
    ) {
        val state = EditorUiState(
            load = EditorLoad.Ready,
            history = if (dirty) EditHistory(PhotoEditRecipe.NONE).checkpoint().replace(edited) else EditHistory(PhotoEditRecipe.NONE),
            tab = EditorTab.ADJUST,
            isEdited = isEdited,
            dialog = dialog,
            work = work,
        )
        compose.setContent {
            ReverieTheme(ThemeMode.DARK) { EditorContent(state, preview = null, tiles = emptyList(), actions = actions) }
        }
    }

    private fun openMenu() = compose.onNodeWithContentDescription("More").performClick()

    private val cancelInDialog = hasText("Cancel") and hasAnyAncestor(isDialog())

    @Test fun `cancel asks the screen to close`() {
        show()
        compose.onNodeWithText("Cancel").performClick()
        assertEquals(listOf("cancel"), calls)
    }

    @Test fun `the discard question offers keep editing and discard, and each does its own thing`() {
        show(dialog = EditorDialog.Discard)
        compose.onNodeWithText("Discard your changes?").assertIsDisplayed()

        compose.onNodeWithText("Keep editing").performClick()
        compose.onNodeWithText("Discard").performClick()

        assertEquals(listOf("dismiss", "discard"), calls)
    }

    @Test fun `the menu always offers save copy, and revert only for a photo that was edited`() {
        show(isEdited = false)
        openMenu()
        compose.onNodeWithText("Save copy").assertIsDisplayed()
        compose.onAllNodesWithText("Revert to original").assertCountEquals(0)
    }

    @Test fun `save copy saves a copy, and revert asks to revert`() {
        show(isEdited = true)
        openMenu()
        compose.onNodeWithText("Save copy").performClick()
        openMenu()
        compose.onNodeWithText("Revert to original").performClick()

        assertEquals(listOf("save ${SaveMode.COPY.name}", "revert"), calls)
    }

    @Test fun `with nothing changed there is nothing to save, as a copy or otherwise`() {
        show(dirty = false)
        compose.onNodeWithText("Save").assertIsNotEnabled()
        openMenu()
        compose.onNodeWithText("Save copy").assertIsNotEnabled()
    }

    @Test fun `the revert question names what is lost, and confirming reverts`() {
        show(isEdited = true, dialog = EditorDialog.Revert)
        compose.onNodeWithText("Revert to the original?").assertIsDisplayed()
        compose.onNodeWithText("Revert").performClick()
        assertEquals(listOf("confirm revert"), calls)
    }

    @Test fun `a photo changed elsewhere says so, and reload starts again`() {
        show(dialog = EditorDialog.Conflict)
        compose.onNodeWithText("This photo changed elsewhere").assertIsDisplayed()
        compose.onNodeWithText("Reload").performClick()
        assertEquals(listOf("reload"), calls)
    }

    @Test fun `a failed save shows the reason`() {
        show(dialog = EditorDialog.Problem("The server could not be reached"))
        compose.onNodeWithText("The server could not be reached").assertIsDisplayed()
    }

    @Test fun `a save under way shows its progress and can be cancelled`() {
        show(work = WorkStatus(SaveMode.REPLACE, SaveProgress.Uploading(40)))
        compose.onNodeWithText("Saving: uploading").assertIsDisplayed()
        compose.onNode(cancelInDialog).performClick()
        assertEquals(listOf("cancel save"), calls)
    }

    @Test fun `a revert under way cannot be cancelled`() {
        show(work = WorkStatus(null, SaveProgress.Starting))
        compose.onNodeWithText("Reverting").assertIsDisplayed()
        compose.onAllNodes(cancelInDialog).assertCountEquals(0)
    }
}
