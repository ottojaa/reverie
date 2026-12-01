package com.reverie.app.editor.session

import com.reverie.app.editor.recipe.PhotoEditRecipe
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EditHistoryTest {
    private val none = PhotoEditRecipe.NONE
    private val one = none.copy(flipH = true)
    private val two = one.copy(flipV = true)

    @Test fun `undo and redo walk the steps`() {
        val history = EditHistory(none).push(one).push(two)

        val back = history.undone()
        assertEquals(one, back.current)
        assertEquals(none, back.undone().current)
        assertEquals(two, back.redone().current)
        assertTrue(back.canRedo)
        assertFalse(back.undone().canUndo)
    }

    @Test fun `a new change after an undo drops what redo held`() {
        val history = EditHistory(none).push(one).undone().push(two)

        assertFalse(history.canRedo)
        assertEquals(none, history.undone().current)
    }

    @Test fun `a drag is one step however many changes it makes`() {
        var history = EditHistory(none).checkpoint()
        for (step in 1..30) history = history.replace(none.copy(straightenDeg = step.toDouble()))

        assertEquals(30.0, history.current.straightenDeg, 0.0)
        assertEquals(none, history.undone().current)
        assertFalse(history.undone().canUndo)
    }

    @Test fun `a drag that ends where it began leaves no step`() {
        val history = EditHistory(none).checkpoint().replace(one).replace(none).withoutEmptyStep()

        assertFalse(history.canUndo)
    }

    @Test fun `pushing the current recipe again makes no step`() {
        assertFalse(EditHistory(none).push(none).canUndo)
    }

    @Test fun `undo with nothing to undo changes nothing`() {
        val history = EditHistory(none)

        assertEquals(history, history.undone())
        assertEquals(history, history.redone())
    }
}
