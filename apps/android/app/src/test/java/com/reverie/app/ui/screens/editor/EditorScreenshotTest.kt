package com.reverie.app.ui.screens.editor

import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalInspectionMode
import app.cash.paparazzi.DeviceConfig
import com.android.resources.Density
import app.cash.paparazzi.Paparazzi
import com.reverie.app.editor.crop.AspectPreset
import com.reverie.app.editor.crop.CropBounds
import com.reverie.app.editor.crop.CropMath
import com.reverie.app.editor.recipe.PhotoEditFilter
import com.reverie.app.editor.recipe.PhotoEditFilterId
import com.reverie.app.editor.recipe.PhotoEditRecipe
import com.reverie.app.editor.render.ArrayPixels
import com.reverie.app.editor.session.AdjustItem
import com.reverie.app.editor.session.EditHistory
import com.reverie.app.editor.session.FilterThumbnails
import com.reverie.app.editor.session.PreviewRenderer
import com.reverie.app.editor.session.RecipeEdits
import com.reverie.app.ui.theme.ReverieTheme
import com.reverie.app.ui.theme.ThemeMode
import org.junit.Rule
import org.junit.Test
import kotlin.math.sin

/** The editor's tabs on a phone, as the drawing has them: the picture is a real render of a made-up landscape. */
class EditorScreenshotTest {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5)

    @Test fun crop() = paparazzi.snapshotEditor(EditorTab.CROP, tilted(), aspect = AspectPreset.PORTRAIT_4_5)

    @Test fun adjust() = paparazzi.snapshotEditor(EditorTab.ADJUST, adjusted(), item = AdjustItem.CONTRAST)

    @Test fun filters() = paparazzi.snapshotEditor(EditorTab.FILTERS, filtered(1.0))

    @Test fun filterStrength() = paparazzi.snapshotEditor(EditorTab.FILTERS, filtered(0.6), strengthOpen = true)

    @Test fun suggestions() = paparazzi.snapshotEditor(
        EditorTab.SUGGESTIONS, adjusted().copy(autoEnhance = true),
    )
}

/** The same screens on the narrowest phone the app supports. */
class EditorNarrowScreenshotTest {
    @get:Rule
    val paparazzi = Paparazzi(
        deviceConfig = DeviceConfig.PIXEL_5.copy(screenWidth = 640, screenHeight = 1136, xdpi = 320, ydpi = 320, density = Density.XHIGH),
    )

    @Test fun cropNarrow() = paparazzi.snapshotEditor(EditorTab.CROP, tilted(), aspect = AspectPreset.PORTRAIT_4_5)

    @Test fun adjustNarrow() = paparazzi.snapshotEditor(EditorTab.ADJUST, adjusted(), item = AdjustItem.HIGHLIGHTS)
}

/** The same screens with the system's text size turned up. */
class EditorLargeTextScreenshotTest {
    @get:Rule
    val paparazzi = Paparazzi(deviceConfig = DeviceConfig.PIXEL_5.copy(fontScale = 1.3f))

    @Test fun adjustLargeText() = paparazzi.snapshotEditor(EditorTab.ADJUST, adjusted(), item = AdjustItem.SHADOWS)

    @Test fun cropLargeText() = paparazzi.snapshotEditor(EditorTab.CROP, tilted(), aspect = AspectPreset.PORTRAIT_4_5)
}

private val photo: ArrayPixels by lazy { landscape(960, 720) }

/** A made-up landscape: a sky going orange at the horizon, a sun, hills, and a house. */
private fun landscape(width: Int, height: Int): ArrayPixels {
    val pixels = IntArray(width * height)
    for (y in 0 until height) for (x in 0 until width) pixels[y * width + x] = landscapePixel(x, y, width, height)
    return ArrayPixels(width, height, pixels)
}

private fun landscapePixel(x: Int, y: Int, width: Int, height: Int): Int {
    val horizon = height * 0.62
    val hill = horizon + 40 * sin(x * 0.011) + 25 * sin(x * 0.031 + 1)
    val sunDistance = Math.hypot(x - width * 0.72, y - height * 0.45)
    val inHouse = x in (width * 0.2).toInt()..(width * 0.34).toInt() && y in (hill - 90).toInt()..hill.toInt()
    return when {
        inHouse -> rgb(214, 190, 150)
        y > hill -> rgb(52 + (y - hill).toInt() / 6, 96 + (y - hill).toInt() / 5, 58)
        sunDistance < 46 -> rgb(255, 238, 190)
        else -> {
            val t = y / horizon
            rgb((92 + 150 * t).toInt(), (150 + 60 * t).toInt(), (225 - 40 * t).toInt())
        }
    }
}

private fun rgb(r: Int, g: Int, b: Int) = (0xFF shl 24) or (r.coerceIn(0, 255) shl 16) or (g.coerceIn(0, 255) shl 8) or b.coerceIn(0, 255)

private fun tilted(): PhotoEditRecipe {
    val tilt = RecipeEdits.setStraighten(PhotoEditRecipe.NONE, photo, -4.0)
    val crop = CropMath.fitAspect(CropBounds(tilt, photo), tilt.crop, 4.0 / 5.0)
    return tilt.copy(crop = crop)
}

private fun adjusted(): PhotoEditRecipe = listOf(
    AdjustItem.EXPOSURE to 18.0,
    AdjustItem.CONTRAST to 24.0,
    AdjustItem.SATURATION to 30.0,
    AdjustItem.WARMTH to -12.0,
).fold(PhotoEditRecipe.NONE) { recipe, (item, value) -> RecipeEdits.setAdjust(recipe, item, value) }

private fun filtered(strength: Double): PhotoEditRecipe =
    PhotoEditRecipe.NONE.copy(filter = PhotoEditFilter(PhotoEditFilterId.DUSK, strength))

private fun Paparazzi.snapshotEditor(
    tab: EditorTab,
    recipe: PhotoEditRecipe,
    aspect: AspectPreset = AspectPreset.FREE,
    item: AdjustItem = AdjustItem.EXPOSURE,
    strengthOpen: Boolean = false,
) {
    val state = EditorUiState(
        load = EditorLoad.Ready,
        history = EditHistory(recipe).checkpoint().replace(recipe),
        tab = tab,
        aspect = aspect,
        adjustItem = item,
        filterStrengthOpen = strengthOpen,
        isEdited = true,
    )
    // The Crop tab shows the whole tilted frame under the crop rectangle; the others show the edit.
    val shown = if (tab == EditorTab.CROP) recipe.copy(crop = com.reverie.app.editor.recipe.PhotoEditCrop.FULL) else recipe
    val preview = PreviewFrame(PreviewRenderer(photo).render(shown).toImageBitmap(), wholeFrame = tab == EditorTab.CROP)
    val tiles = FilterThumbnails.render(photo).map { (id, image) -> FilterTile(id, image.toImageBitmap()) }
    snapshot { Dark { EditorContent(state, preview, tiles, EditorActions()) } }
}

@Composable
private fun Dark(content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalInspectionMode provides true) { ReverieTheme(ThemeMode.DARK, content = content) }
}
