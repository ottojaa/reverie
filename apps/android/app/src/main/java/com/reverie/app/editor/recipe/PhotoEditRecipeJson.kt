package com.reverie.app.editor.recipe

import kotlinx.serialization.SerializationException
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

/** A recipe the server's schema would refuse. The message says which rule it broke. */
class InvalidRecipeException(message: String, cause: Throwable? = null) : IllegalArgumentException(message, cause)

private const val CROP_EDGE_TOLERANCE = 1e-6
private const val STRAIGHTEN_LIMIT = 45.0
private const val SLIDER_LIMIT = 100.0

/**
 * Reads and writes recipes exactly as strictly as the server: an unknown field, a value out of range or a crop
 * outside the frame is refused rather than ignored.
 */
object PhotoEditRecipeJson {
    private val strict = Json {
        ignoreUnknownKeys = false
        isLenient = false
        coerceInputValues = false
        // Every field is sent, so the server stores a complete recipe whatever its defaults become.
        encodeDefaults = true
        explicitNulls = true
    }

    fun decode(text: String): PhotoEditRecipe {
        val recipe = try {
            strict.decodeFromString<PhotoEditRecipe>(text)
        } catch (e: SerializationException) {
            throw InvalidRecipeException("Recipe is not valid JSON for a photo edit", e)
        }
        return assertValid(recipe)
    }

    fun encode(recipe: PhotoEditRecipe): String = strict.encodeToString(assertValid(recipe))

    /** Returns [recipe] when the server would accept it, otherwise throws [InvalidRecipeException]. */
    fun assertValid(recipe: PhotoEditRecipe): PhotoEditRecipe {
        if (recipe.version != PhotoEditRecipe.VERSION) throw InvalidRecipeException("Unknown recipe version: ${recipe.version}")
        assertCrop(recipe.crop)
        if (recipe.straightenDeg !in -STRAIGHTEN_LIMIT..STRAIGHTEN_LIMIT) throw InvalidRecipeException("Straighten is out of range")
        if (recipe.quarterTurns !in 0..3) throw InvalidRecipeException("Quarter turns are out of range")
        assertAdjust(recipe.adjust)
        recipe.filter?.let { if (it.strength !in 0.0..1.0) throw InvalidRecipeException("Filter strength is out of range") }
        return recipe
    }

    private fun assertCrop(crop: PhotoEditCrop) {
        val fractions = listOf(crop.x, crop.y, crop.width, crop.height)
        if (fractions.any { it !in 0.0..1.0 }) throw InvalidRecipeException("Crop is out of range")
        if (crop.width <= 0.0 || crop.height <= 0.0) throw InvalidRecipeException("Crop is empty")
        if (crop.x + crop.width > 1 + CROP_EDGE_TOLERANCE || crop.y + crop.height > 1 + CROP_EDGE_TOLERANCE) {
            throw InvalidRecipeException("Crop is outside the frame")
        }
    }

    private fun assertAdjust(adjust: PhotoEditAdjust) {
        val sliders = with(adjust) {
            listOf(exposure, brightness, contrast, highlights, shadows, whites, blacks, saturation, warmth, tint, vignette)
        }
        if (sliders.any { it !in -SLIDER_LIMIT..SLIDER_LIMIT }) throw InvalidRecipeException("A slider is out of range")
    }
}
