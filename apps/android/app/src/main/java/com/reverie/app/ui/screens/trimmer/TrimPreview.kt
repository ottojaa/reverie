package com.reverie.app.ui.screens.trimmer

import android.view.View
import androidx.annotation.OptIn
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Pause
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem
import androidx.media3.common.PlaybackException
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.datasource.okhttp.OkHttpDataSource
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.SeekParameters
import androidx.media3.exoplayer.source.DefaultMediaSourceFactory
import androidx.media3.ui.PlayerView
import com.reverie.app.di.AuthedOkHttpEntryPoint
import com.reverie.app.editor.video.TrimMath
import com.reverie.app.editor.video.TrimRange
import dagger.hilt.android.EntryPointAccessors
import kotlinx.coroutines.delay

/** How often playback is checked against the end of the kept part. */
private const val WATCH_INTERVAL_MS = 50L

/**
 * Plays the original video inside the kept part only: it loops from the start handle to the end handle. The player
 * is not clipped (that would load it again on every drag); a watcher sends it back to the start when it reaches the end.
 * [scrubMs], set while a handle is dragged, shows that moment. Seeks land on the keyframe before the time, as the
 * server's cut will, so playback may begin a little before the start handle: only the end is watched.
 */
@OptIn(UnstableApi::class)
@Composable
fun TrimPreview(url: String, range: TrimRange, scrubMs: Long?, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val player = remember(url) {
        val client = EntryPointAccessors
            .fromApplication(context.applicationContext, AuthedOkHttpEntryPoint::class.java)
            .okHttpClient()
        ExoPlayer.Builder(context)
            .setMediaSourceFactory(DefaultMediaSourceFactory(OkHttpDataSource.Factory(client)))
            .build()
            .apply {
                setSeekParameters(SeekParameters.PREVIOUS_SYNC)
                setMediaItem(MediaItem.fromUri(url))
                prepare()
            }
    }
    var playing by remember(player) { mutableStateOf(false) }
    var failed by remember(player) { mutableStateOf(false) }
    val currentRange by rememberUpdatedState(range)
    var draggedSincePlay by remember(player) { mutableStateOf(false) }

    DisposableEffect(player) {
        val listener = object : Player.Listener {
            override fun onIsPlayingChanged(isPlaying: Boolean) {
                playing = isPlaying
            }

            override fun onPlayerError(error: PlaybackException) {
                failed = true
            }
        }
        player.addListener(listener)
        onDispose {
            player.removeListener(listener)
            player.release()
        }
    }

    LaunchedEffect(player, scrubMs) {
        val at = scrubMs ?: return@LaunchedEffect
        draggedSincePlay = true
        player.pause()
        player.seekTo(at)
    }
    LaunchedEffect(player) {
        while (true) {
            delay(WATCH_INTERVAL_MS)
            if (player.isPlaying && player.currentPosition >= currentRange.endMs) player.seekTo(currentRange.startMs)
        }
    }

    Box(modifier.background(Color.Black), contentAlignment = Alignment.Center) {
        AndroidView(
            factory = { ctx ->
                PlayerView(ctx).apply {
                    this.player = player
                    useController = false
                    importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_NO
                }
            },
            update = { it.player = player },
            modifier = Modifier.matchParentSize(),
        )
        if (failed) {
            Text("The preview cannot be played, but you can still trim.", color = Color.White, modifier = Modifier.padding(16.dp))
            return@Box
        }
        PlayButton(playing) {
            if (playing) return@PlayButton player.pause()
            TrimMath.playFromMs(player.currentPosition, range, draggedSincePlay)?.let(player::seekTo)
            draggedSincePlay = false
            player.play()
        }
    }
}

@Composable
internal fun PlayButton(playing: Boolean, onClick: () -> Unit) {
    IconButton(
        onClick = onClick,
        modifier = Modifier.size(56.dp).background(Color.Black.copy(alpha = 0.45f), CircleShape),
    ) {
        Icon(
            imageVector = if (playing) Icons.Filled.Pause else Icons.Filled.PlayArrow,
            contentDescription = if (playing) "Pause" else "Play the kept part",
            tint = Color.White,
            modifier = Modifier.size(32.dp),
        )
    }
}
