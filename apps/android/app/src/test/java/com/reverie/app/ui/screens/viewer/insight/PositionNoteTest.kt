package com.reverie.app.ui.screens.viewer.insight

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import org.junit.Assert.assertEquals
import org.junit.Test

/** The position note, on the cases the web runs too (libs/shared/src/helpers/position-age.test.ts). */
class PositionNoteTest {
    @Test fun `words an old position as the web does`() {
        val text = checkNotNull(javaClass.classLoader?.getResource("position-notes.json")) { "Missing fixture" }
            .readText()
        val cases = Json.parseToJsonElement(text).jsonObject.getValue("cases").jsonArray.map { it.jsonObject }

        val notes = cases.map { case ->
            val takenAt = case.getValue("takenAt").takeUnless { it is JsonNull }?.jsonPrimitive?.contentOrNull
            val age = case.getValue("ageSeconds").jsonPrimitive.longOrNull
            case.getValue("name").jsonPrimitive.content to positionNote(takenAt, age)
        }

        val expected = cases.map { case ->
            case.getValue("name").jsonPrimitive.content to case.getValue("note").jsonPrimitive.contentOrNull
        }
        assertEquals(expected, notes)
    }
}
