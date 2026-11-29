package com.reverie.app.ui.screens.viewer.viewers

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableState
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.platform.LocalContext
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat

/**
 * Whether a video page is in fullscreen, which is the system bars hidden. The phone's orientation is
 * left to the sensor and the user's rotation lock. Saved, so it outlives a recreated activity; it ends
 * when the page stops being [active], the one the pager has settled on.
 */
@Composable
internal fun rememberVideoFullscreen(active: Boolean): MutableState<Boolean> {
    val fullscreen = rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(active) { if (!active) fullscreen.value = false }
    if (fullscreen.value && active) HiddenSystemBars()
    return fullscreen
}

/**
 * Hides the system bars for as long as it is composed; a swipe from an edge shows them briefly.
 * Every page shares the one window, so only the page in fullscreen may compose this: a pager neighbour
 * that wrote "shown" as it came or went would undo that page's hide.
 */
@Composable
private fun HiddenSystemBars() {
    val context = LocalContext.current
    val window = remember(context) { context.findActivity()?.window } ?: return
    DisposableEffect(window) {
        val bars = WindowInsetsControllerCompat(window, window.decorView)
        bars.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        bars.hide(WindowInsetsCompat.Type.systemBars())
        onDispose { bars.show(WindowInsetsCompat.Type.systemBars()) }
    }
}

/** Unwrap the (possibly ContextWrapper-wrapped) Compose context to the hosting Activity. */
private fun Context.findActivity(): Activity? {
    var ctx: Context = this
    while (ctx is ContextWrapper) {
        if (ctx is Activity) return ctx
        ctx = ctx.baseContext
    }
    return null
}
