package com.reverie.app.ui.screens.editor

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import com.reverie.app.editor.crop.CropHandle
import com.reverie.app.editor.recipe.PhotoEditCrop

/**
 * The photo as the edit shows it. On the Crop tab the whole tilted picture is shown with the crop rectangle on top of
 * it; on the other tabs the picture is the crop itself.
 */
@Composable
fun EditorPicture(
    preview: PreviewFrame?,
    crop: PhotoEditCrop,
    showCrop: Boolean,
    onCropDrag: (CropHandle?, Double, Double) -> Unit,
    onGestureFinished: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(modifier.fillMaxSize().padding(16.dp), contentAlignment = Alignment.Center) {
        if (preview == null) {
            CircularProgressIndicator()
            return@Box
        }
        val image = preview.image
        Box(Modifier.aspectRatio(image.width.toFloat() / image.height)) {
            Image(
                bitmap = image,
                contentDescription = "The photo being edited",
                contentScale = ContentScale.FillBounds,
                modifier = Modifier.fillMaxSize(),
            )
            if (showCrop && preview.wholeFrame) {
                CropOverlay(crop, onCropDrag, onGestureFinished, Modifier.fillMaxSize())
            }
        }
    }
}
