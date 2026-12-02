package com.reverie.app.editor.recipe

import kotlinx.serialization.SerialName
import kotlinx.serialization.SerializationException
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive

/**
 * Which part of a video is kept, on the timeline of the ORIGINAL, kept beside it so the trim can be reopened.
 * Mirrors `VideoTrimRecipeSchema` in `libs/shared` (recipe version 1); a test decodes the fixture file the Zod tests
 * read, so the two cannot drift apart. It is a different shape from [PhotoEditRecipe] on purpose (it has a `kind`):
 * a video's recipe is never decoded as a photo's, nor the other way round.
 */
@Serializable
data class VideoTrimRecipe(
    val kind: String,
    val version: Int,
    @SerialName("start_ms") val startMs: Long,
    @SerialName("end_ms") val endMs: Long,
) {
    companion object {
        const val KIND = "video_trim"
        const val VERSION = 1

        fun of(startMs: Long, endMs: Long) = VideoTrimRecipe(KIND, VERSION, startMs, endMs)
    }
}

/** Reads and writes a video recipe as strictly as the server: an unknown or missing field, or a fractional time, is refused. */
object VideoTrimRecipeJson {
    private val strict = Json {
        ignoreUnknownKeys = false
        isLenient = false
        coerceInputValues = false
        encodeDefaults = true
        explicitNulls = true
    }

    fun decode(text: String): VideoTrimRecipe {
        val recipe = try {
            assertNumbersAreNumbers(strict.parseToJsonElement(text))
            strict.decodeFromString<VideoTrimRecipe>(text)
        } catch (e: SerializationException) {
            throw InvalidRecipeException("Recipe is not valid JSON for a video trim", e)
        }
        return assertValid(recipe)
    }

    /** The decoder reads a quoted number (`"1000"`) as a number even when strict; the server's schema does not. */
    private fun assertNumbersAreNumbers(element: JsonElement) {
        val fields = element as? JsonObject ?: return
        for (name in listOf("version", "start_ms", "end_ms")) {
            val value = fields[name] as? JsonPrimitive ?: continue
            if (value.isString) throw SerializationException("Not a number: $name")
        }
    }

    fun encode(recipe: VideoTrimRecipe): String = strict.encodeToString(assertValid(recipe))

    /** Returns [recipe] when the server would accept it, otherwise throws [InvalidRecipeException]. */
    fun assertValid(recipe: VideoTrimRecipe): VideoTrimRecipe {
        if (recipe.kind != VideoTrimRecipe.KIND) throw InvalidRecipeException("Not a video trim: " + recipe.kind)
        if (recipe.version != VideoTrimRecipe.VERSION) throw InvalidRecipeException("Unknown recipe version: " + recipe.version)
        if (recipe.startMs < 0) throw InvalidRecipeException("Start is before the beginning")
        if (recipe.endMs <= recipe.startMs) throw InvalidRecipeException("End is not after the start")
        return recipe
    }
}
