package com.reverie.app.editor.session

import com.reverie.app.editor.crop.CropBounds
import com.reverie.app.editor.crop.CropMath
import com.reverie.app.editor.recipe.PhotoEditAdjust
import com.reverie.app.editor.recipe.PhotoEditCrop
import com.reverie.app.editor.recipe.PhotoEditFilter
import com.reverie.app.editor.recipe.PhotoEditFilterId
import com.reverie.app.editor.recipe.PhotoEditRecipe
import com.reverie.app.editor.render.PixelAccess

/** The eleven sliders of the Adjust tab, in the order the tab lists them. */
enum class AdjustItem(val label: String) {
    EXPOSURE("Exposure"),
    BRIGHTNESS("Brightness"),
    CONTRAST("Contrast"),
    HIGHLIGHTS("Highlights"),
    SHADOWS("Shadows"),
    WHITES("Whites"),
    BLACKS("Blacks"),
    SATURATION("Saturation"),
    WARMTH("Warmth"),
    TINT("Tint"),
    VIGNETTE("Vignette"),
    ;

    fun valueIn(adjust: PhotoEditAdjust): Double = when (this) {
        EXPOSURE -> adjust.exposure
        BRIGHTNESS -> adjust.brightness
        CONTRAST -> adjust.contrast
        HIGHLIGHTS -> adjust.highlights
        SHADOWS -> adjust.shadows
        WHITES -> adjust.whites
        BLACKS -> adjust.blacks
        SATURATION -> adjust.saturation
        WARMTH -> adjust.warmth
        TINT -> adjust.tint
        VIGNETTE -> adjust.vignette
    }

    fun with(adjust: PhotoEditAdjust, value: Double): PhotoEditAdjust = when (this) {
        EXPOSURE -> adjust.copy(exposure = value)
        BRIGHTNESS -> adjust.copy(brightness = value)
        CONTRAST -> adjust.copy(contrast = value)
        HIGHLIGHTS -> adjust.copy(highlights = value)
        SHADOWS -> adjust.copy(shadows = value)
        WHITES -> adjust.copy(whites = value)
        BLACKS -> adjust.copy(blacks = value)
        SATURATION -> adjust.copy(saturation = value)
        WARMTH -> adjust.copy(warmth = value)
        TINT -> adjust.copy(tint = value)
        VIGNETTE -> adjust.copy(vignette = value)
    }
}

/** Every change the editor makes to a recipe, as pure functions: each takes a recipe and gives the next one. */
object RecipeEdits {
    /** A slider moved by hand: the recipe is no longer the one-tap enhance's, so the mark goes. */
    fun setAdjust(recipe: PhotoEditRecipe, item: AdjustItem, value: Double): PhotoEditRecipe =
        recipe.copy(adjust = item.with(recipe.adjust, value.coerceIn(-100.0, 100.0)), autoEnhance = false)

    fun autoEnhance(recipe: PhotoEditRecipe, photo: PixelAccess, enhance: (PixelAccess) -> PhotoEditAdjust): PhotoEditRecipe =
        recipe.copy(adjust = enhance(photo), autoEnhance = true)

    /** Picks a filter at full strength; null clears it. Picking the filter that is already on keeps its strength. */
    fun setFilter(recipe: PhotoEditRecipe, id: PhotoEditFilterId?): PhotoEditRecipe = when {
        id == null -> recipe.copy(filter = null)
        recipe.filter?.id == id -> recipe
        else -> recipe.copy(filter = PhotoEditFilter(id, 1.0))
    }

    fun setFilterStrength(recipe: PhotoEditRecipe, strength: Double): PhotoEditRecipe =
        recipe.copy(filter = recipe.filter?.copy(strength = strength.coerceIn(0.0, 1.0)))

    /** Straightens by [degrees], keeping the crop's shape and place and cutting it back where the tilt needs. */
    fun setStraighten(recipe: PhotoEditRecipe, photo: PixelAccess, degrees: Double): PhotoEditRecipe {
        val tilted = recipe.copy(straightenDeg = degrees.coerceIn(-45.0, 45.0))
        val before = CropBounds(recipe, photo)
        val after = CropBounds(tilted, photo)
        val crop = recipe.crop
        val widthPx = crop.width * before.frameWidth
        val heightPx = crop.height * before.frameHeight
        val centreX = (crop.x + crop.width / 2 - 0.5) * before.frameWidth / after.frameWidth + 0.5
        val centreY = (crop.y + crop.height / 2 - 0.5) * before.frameHeight / after.frameHeight + 0.5
        val shrink = maxOf(1.0, widthPx / after.frameWidth, heightPx / after.frameHeight)
        val shape = PhotoEditCrop(0.0, 0.0, widthPx / after.frameWidth / shrink, heightPx / after.frameHeight / shrink)
        return tilted.copy(crop = CropMath.fitInside(after, shape, centreX, centreY))
    }

    /** Turns the picture a quarter clockwise as it looks on screen; the crop turns with it. */
    fun rotate(recipe: PhotoEditRecipe): PhotoEditRecipe {
        // A mirrored picture turns the other way round in the recipe's own order (turns first, flips last).
        val step = if (recipe.flipH != recipe.flipV) 3 else 1
        val crop = recipe.crop
        return recipe.copy(
            quarterTurns = (recipe.quarterTurns + step) % 4,
            crop = PhotoEditCrop(1 - crop.y - crop.height, crop.x, crop.height, crop.width).clamped(),
        )
    }

    fun flipHorizontal(recipe: PhotoEditRecipe): PhotoEditRecipe = recipe.copy(
        flipH = !recipe.flipH,
        crop = recipe.crop.copy(x = 1 - recipe.crop.x - recipe.crop.width).clamped(),
    )

    fun flipVertical(recipe: PhotoEditRecipe): PhotoEditRecipe = recipe.copy(
        flipV = !recipe.flipV,
        crop = recipe.crop.copy(y = 1 - recipe.crop.y - recipe.crop.height).clamped(),
    )

    /** Undoes everything the Crop tab does: the crop, the tilt, the turns and the flips. */
    fun resetCrop(recipe: PhotoEditRecipe): PhotoEditRecipe = recipe.copy(
        crop = PhotoEditCrop.FULL, straightenDeg = 0.0, quarterTurns = 0, flipH = false, flipV = false,
    )

    /** A tab's changes that the reset of a slider row undoes. */
    fun resetAdjust(recipe: PhotoEditRecipe, item: AdjustItem): PhotoEditRecipe = setAdjust(recipe, item, 0.0)
}
