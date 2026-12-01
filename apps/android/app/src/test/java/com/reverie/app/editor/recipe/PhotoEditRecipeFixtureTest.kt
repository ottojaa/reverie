package com.reverie.app.editor.recipe

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test

/** The fixture is the file the Zod tests of `libs/shared` read: both sides must agree on every case. */
class PhotoEditRecipeFixtureTest {
    private val fixture: JsonObject = Json.parseToJsonElement(
        checkNotNull(javaClass.classLoader?.getResource("photo-edit-recipes.json")) { "Missing fixture" }.readText(),
    ).jsonObject

    private fun cases(key: String): JsonArray = fixture.getValue(key).jsonArray

    @Test
    fun `every valid recipe decodes to what the schema parses it to`() {
        val valid = cases("valid")
        assertTrue(valid.isNotEmpty())
        for (case in valid) {
            val name = case.jsonObject.getValue("name").jsonPrimitive.content
            val decoded = PhotoEditRecipeJson.decode(case.jsonObject.getValue("recipe").toString())
            val parsed = PhotoEditRecipeJson.decode(case.jsonObject.getValue("parsed").toString())
            assertEquals(name, parsed, decoded)
        }
    }

    @Test
    fun `every invalid recipe is refused`() {
        val invalid = cases("invalid")
        assertTrue(invalid.isNotEmpty())
        for (case in invalid) {
            val name = case.jsonObject.getValue("name").jsonPrimitive.content
            try {
                PhotoEditRecipeJson.decode(case.jsonObject.getValue("recipe").toString())
                fail("Accepted an invalid recipe: $name")
            } catch (expected: InvalidRecipeException) {
                // Refused, as the server does.
            }
        }
    }

    @Test
    fun `an encoded recipe is read back unchanged`() {
        for (case in cases("valid")) {
            val parsed = PhotoEditRecipeJson.decode(case.jsonObject.getValue("parsed").toString())
            assertEquals(parsed, PhotoEditRecipeJson.decode(PhotoEditRecipeJson.encode(parsed)))
        }
    }

    @Test
    fun `an encoded recipe says every field so the server stores a complete one`() {
        val text = PhotoEditRecipeJson.encode(PhotoEditRecipe.NONE)
        val fields = Json.parseToJsonElement(text).jsonObject.keys
        assertEquals(
            setOf("version", "crop", "straighten_deg", "quarter_turns", "flip_h", "flip_v", "adjust", "filter", "auto_enhance"),
            fields,
        )
    }
}
