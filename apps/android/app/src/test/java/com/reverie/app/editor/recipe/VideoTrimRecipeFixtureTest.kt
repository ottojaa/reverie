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
class VideoTrimRecipeFixtureTest {
    private val fixture: JsonObject = Json.parseToJsonElement(
        checkNotNull(javaClass.classLoader?.getResource("video-edit-recipes.json")) { "Missing fixture" }.readText(),
    ).jsonObject

    private fun cases(key: String): JsonArray = fixture.getValue(key).jsonArray

    private fun JsonObject.caseName() = getValue("name").jsonPrimitive.content

    private fun JsonObject.recipeText() = getValue("recipe").toString()

    @Test
    fun `every valid recipe decodes to the times it says`() {
        val valid = cases("valid")
        assertTrue(valid.isNotEmpty())
        for (case in valid.map { it.jsonObject }) {
            val raw = case.getValue("recipe").jsonObject
            val decoded = VideoTrimRecipeJson.decode(case.recipeText())
            assertEquals(case.caseName(), raw.getValue("start_ms").jsonPrimitive.content.toLong(), decoded.startMs)
            assertEquals(case.caseName(), raw.getValue("end_ms").jsonPrimitive.content.toLong(), decoded.endMs)
        }
    }

    @Test
    fun `every invalid recipe is refused`() {
        val invalid = cases("invalid")
        assertTrue(invalid.isNotEmpty())
        for (case in invalid.map { it.jsonObject }) {
            try {
                VideoTrimRecipeJson.decode(case.recipeText())
                fail("Accepted an invalid recipe: " + case.caseName())
            } catch (expected: InvalidRecipeException) {
                // Refused, as the server does.
            }
        }
    }

    @Test
    fun `a video recipe is refused by the photo codec`() {
        val rejected = cases("rejectedByThePhotoSchema")
        assertTrue(rejected.isNotEmpty())
        for (case in rejected.map { it.jsonObject }) {
            try {
                PhotoEditRecipeJson.decode(case.recipeText())
                fail("The photo codec accepted: " + case.caseName())
            } catch (expected: InvalidRecipeException) {
                // A video recipe is never read as a photo's.
            }
        }
    }

    @Test
    fun `an encoded recipe is read back unchanged and says every field`() {
        for (case in cases("valid").map { it.jsonObject }) {
            val decoded = VideoTrimRecipeJson.decode(case.recipeText())
            val text = VideoTrimRecipeJson.encode(decoded)
            assertEquals(decoded, VideoTrimRecipeJson.decode(text))
            assertEquals(setOf("kind", "version", "start_ms", "end_ms"), Json.parseToJsonElement(text).jsonObject.keys)
        }
    }
}
