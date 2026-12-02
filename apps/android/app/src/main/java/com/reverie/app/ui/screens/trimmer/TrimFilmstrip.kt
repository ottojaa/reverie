package com.reverie.app.ui.screens.trimmer

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.focusable
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.input.key.Key
import androidx.compose.ui.input.key.KeyEventType
import androidx.compose.ui.input.key.key
import androidx.compose.ui.input.key.onKeyEvent
import androidx.compose.ui.input.key.type
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import com.reverie.app.editor.video.TrimMath
import com.reverie.app.editor.video.TrimRange
import com.reverie.app.editor.video.formatTrimTime
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/** How many frames the server is asked for: one strip per video, whatever the screen. */
const val FILMSTRIP_FRAMES = 10

private val STRIP_HEIGHT = 64.dp
private val HANDLE_WIDTH = 16.dp

/** Room left and right of the frames for the handles to sit in at the very ends. */
private val TRACK_INSET = 32.dp

/** A handle's touch target is wider than what is drawn. */
private val HIT_WIDTH = 48.dp
private val CORNER = 10.dp
private val BORDER = 2.dp

/** What an arrow key moves a handle by. */
private const val KEY_STEP_MS = 100L

/**
 * The frames of the video with the two handles on it. The kept part is the window between the handles; the rest is
 * dimmed. A handle is dragged, nudged with the arrow keys, or adjusted by an accessibility service.
 */
@Composable
fun TrimFilmstrip(
    frames: ImageBitmap?,
    durationMs: Long,
    range: TrimRange,
    onStartMoved: (Long) -> Unit,
    onEndMoved: (Long) -> Unit,
    modifier: Modifier = Modifier,
) {
    BoxWithConstraints(modifier.fillMaxWidth().height(STRIP_HEIGHT)) {
        val density = LocalDensity.current
        val insetPx = with(density) { TRACK_INSET.toPx() }
        val handlePx = with(density) { HANDLE_WIDTH.toPx() }
        val hitPx = with(density) { HIT_WIDTH.toPx() }
        val trackPx = with(density) { maxWidth.toPx() } - 2 * insetPx
        val startPx = insetPx + trackPx * TrimMath.fractionOf(range.startMs, durationMs)
        val endPx = insetPx + trackPx * TrimMath.fractionOf(range.endMs, durationMs)
        val colors = HandleColors(MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.onPrimary)

        Canvas(Modifier.fillMaxWidth().height(STRIP_HEIGHT)) {
            drawTrack(frames, insetPx, trackPx, startPx, endPx)
            drawWindow(colors, startPx, endPx, handlePx)
        }
        HandleTarget(
            label = "Start of the kept part",
            centerPx = startPx - handlePx / 2,
            hitPx = hitPx,
            ms = range.startMs,
            durationMs = durationMs,
            trackPx = trackPx,
            onMove = onStartMoved,
        )
        HandleTarget(
            label = "End of the kept part",
            centerPx = endPx + handlePx / 2,
            hitPx = hitPx,
            ms = range.endMs,
            durationMs = durationMs,
            trackPx = trackPx,
            onMove = onEndMoved,
        )
    }
}

private class HandleColors(val fill: Color, val grip: Color)

/** The frames, side by side, each cut to fit its cell; the parts outside the window are dimmed. */
private fun DrawScope.drawTrack(frames: ImageBitmap?, insetPx: Float, trackPx: Float, startPx: Float, endPx: Float) {
    val corner = CORNER.toPx()
    val track = Path().apply { addRoundRect(RoundRect(insetPx, 0f, insetPx + trackPx, size.height, CornerRadius(corner))) }
    clipPath(track) {
        if (frames == null) drawRect(Color.White.copy(alpha = 0.08f), Offset(insetPx, 0f), Size(trackPx, size.height))
        else drawFrames(frames, insetPx, trackPx)
        val dim = Color.Black.copy(alpha = 0.62f)
        drawRect(dim, Offset(insetPx, 0f), Size(startPx - insetPx, size.height))
        drawRect(dim, Offset(endPx, 0f), Size(insetPx + trackPx - endPx, size.height))
    }
}

private fun DrawScope.drawFrames(frames: ImageBitmap, insetPx: Float, trackPx: Float) {
    val cellWidth = trackPx / FILMSTRIP_FRAMES
    val frameWidth = frames.width / FILMSTRIP_FRAMES
    // The middle of each frame that fits a cell's shape.
    val shown = min(frameWidth.toFloat(), frames.height * cellWidth / size.height).roundToInt().coerceAtLeast(1)
    for (i in 0 until FILMSTRIP_FRAMES) {
        drawImage(
            image = frames,
            srcOffset = IntOffset(i * frameWidth + (frameWidth - shown) / 2, 0),
            srcSize = IntSize(shown, frames.height),
            dstOffset = IntOffset((insetPx + i * cellWidth).roundToInt(), 0),
            dstSize = IntSize(cellWidth.roundToInt() + 1, size.height.roundToInt()),
        )
    }
}

/** The border of the kept part and the two handles outside its edges. */
private fun DrawScope.drawWindow(colors: HandleColors, startPx: Float, endPx: Float, handlePx: Float) {
    val border = BORDER.toPx()
    val corner = CornerRadius(CORNER.toPx() / 2)
    drawRect(colors.fill, Offset(startPx, 0f), Size(endPx - startPx, border))
    drawRect(colors.fill, Offset(startPx, size.height - border), Size(endPx - startPx, border))
    drawHandle(colors, startPx - handlePx, handlePx, corner)
    drawHandle(colors, endPx, handlePx, corner)
}

private fun DrawScope.drawHandle(colors: HandleColors, left: Float, width: Float, corner: CornerRadius) {
    drawRoundRect(colors.fill, Offset(left, 0f), Size(width, size.height), corner)
    val grip = Size(2.dp.toPx(), 20.dp.toPx())
    drawRoundRect(colors.grip, Offset(left + (width - grip.width) / 2, (size.height - grip.height) / 2), grip, CornerRadius(grip.width / 2))
}

/** The invisible, finger-sized control of one handle. */
@Composable
private fun HandleTarget(
    label: String,
    centerPx: Float,
    hitPx: Float,
    ms: Long,
    durationMs: Long,
    trackPx: Float,
    onMove: (Long) -> Unit,
) {
    val currentMs by rememberUpdatedState(ms)
    val currentTrack by rememberUpdatedState(trackPx)
    val currentDuration by rememberUpdatedState(durationMs)
    val move by rememberUpdatedState(onMove)
    Box(
        Modifier
            .offset { IntOffset((centerPx - hitPx / 2).roundToInt(), 0) }
            .size(HIT_WIDTH, STRIP_HEIGHT)
            .semantics {
                contentDescription = label
                stateDescription = formatTrimTime(ms)
                progressBarRangeInfo = ProgressBarRangeInfo(ms.toFloat(), 0f..durationMs.toFloat())
                setProgress { target ->
                    move(target.roundToLong())
                    true
                }
            }
            .onKeyEvent { event ->
                if (event.type != KeyEventType.KeyDown) return@onKeyEvent false
                val step = when (event.key) {
                    Key.DirectionLeft -> -KEY_STEP_MS
                    Key.DirectionRight -> KEY_STEP_MS
                    else -> return@onKeyEvent false
                }
                move(currentMs + step)
                true
            }
            .focusable()
            .pointerInput(Unit) {
                var base = 0L
                var travelled = 0f
                detectHorizontalDragGestures(
                    onDragStart = {
                        base = currentMs
                        travelled = 0f
                    },
                    onHorizontalDrag = { change, delta ->
                        change.consume()
                        travelled += delta
                        move(base + (travelled / currentTrack * currentDuration).roundToLong())
                    },
                )
            },
    )
}
