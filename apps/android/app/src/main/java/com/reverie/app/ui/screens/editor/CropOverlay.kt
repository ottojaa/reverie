package com.reverie.app.ui.screens.editor

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.drag
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.input.pointer.positionChange
import androidx.compose.ui.unit.dp
import com.reverie.app.editor.crop.CropHandle
import com.reverie.app.editor.crop.CropHit
import com.reverie.app.editor.recipe.PhotoEditCrop

private val Dim = Color(0x99000000)
private val Line = Color.White
private val Grid = Color(0x66FFFFFF)

/** The crop rectangle over the whole picture: a dimmed outside, thirds, handles, and the drag that moves them. */
@Composable
fun CropOverlay(
    crop: PhotoEditCrop,
    onDrag: (CropHandle?, Double, Double) -> Unit,
    onFinished: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val currentCrop by rememberUpdatedState(crop)
    val currentDrag by rememberUpdatedState(onDrag)
    val currentFinished by rememberUpdatedState(onFinished)
    Canvas(
        modifier.pointerInput(Unit) {
            val slop = 28.dp.toPx()
            awaitEachGesture {
                val down = awaitFirstDown()
                val width = size.width.toFloat()
                val height = size.height.toFloat()
                val hit = CropHit.at(currentCrop, down.position.x, down.position.y, width, height, slop)
                    ?: return@awaitEachGesture
                val handle = (hit as? CropHit.Handle)?.handle
                drag(down.id) { change ->
                    val delta = change.positionChange()
                    change.consume()
                    currentDrag(handle, (delta.x / width).toDouble(), (delta.y / height).toDouble())
                }
                currentFinished()
            }
        },
    ) { drawCrop(crop) }
}

private fun DrawScope.drawCrop(crop: PhotoEditCrop) {
    val left = (crop.x * size.width).toFloat()
    val top = (crop.y * size.height).toFloat()
    val width = (crop.width * size.width).toFloat()
    val height = (crop.height * size.height).toFloat()
    drawDim(left, top, width, height)
    drawThirds(left, top, width, height)
    drawRect(Line, Offset(left, top), Size(width, height), style = Stroke(1.dp.toPx()))
    drawHandles(left, top, width, height)
}

private fun DrawScope.drawDim(left: Float, top: Float, width: Float, height: Float) {
    drawRect(Dim, Offset.Zero, Size(size.width, top))
    drawRect(Dim, Offset(0f, top + height), Size(size.width, size.height - top - height))
    drawRect(Dim, Offset(0f, top), Size(left, height))
    drawRect(Dim, Offset(left + width, top), Size(size.width - left - width, height))
}

private fun DrawScope.drawThirds(left: Float, top: Float, width: Float, height: Float) {
    val stroke = 0.5.dp.toPx()
    for (i in 1..2) {
        val x = left + width * i / 3
        val y = top + height * i / 3
        drawLine(Grid, Offset(x, top), Offset(x, top + height), stroke)
        drawLine(Grid, Offset(left, y), Offset(left + width, y), stroke)
    }
}

private fun DrawScope.drawHandles(left: Float, top: Float, width: Float, height: Float) {
    val thick = 3.dp.toPx()
    val arm = minOf(24.dp.toPx(), width / 3, height / 3)
    val right = left + width
    val bottom = top + height
    for ((cx, sx) in listOf(left to 1f, right to -1f)) {
        for ((cy, sy) in listOf(top to 1f, bottom to -1f)) {
            drawLine(Line, Offset(cx - sx * thick / 2, cy), Offset(cx + sx * arm, cy), thick)
            drawLine(Line, Offset(cx, cy - sy * thick / 2), Offset(cx, cy + sy * arm), thick)
        }
    }
    val bar = minOf(16.dp.toPx(), width / 6, height / 6)
    drawLine(Line, Offset(left + width / 2 - bar, top), Offset(left + width / 2 + bar, top), thick)
    drawLine(Line, Offset(left + width / 2 - bar, bottom), Offset(left + width / 2 + bar, bottom), thick)
    drawLine(Line, Offset(left, top + height / 2 - bar), Offset(left, top + height / 2 + bar), thick)
    drawLine(Line, Offset(right, top + height / 2 - bar), Offset(right, top + height / 2 + bar), thick)
}
