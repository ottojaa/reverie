package com.reverie.app.ui.screens.upload

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.net.Uri
import android.provider.MediaStore
import android.view.View
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.test.core.app.ApplicationProvider
import coil.Coil
import coil.ImageLoader
import com.reverie.app.data.api.ServerUrlProvider
import com.reverie.app.data.image.FakeThumbnailProvider
import com.reverie.app.data.image.VideoThumbnail
import com.reverie.app.data.local.PrivateDocumentStore
import com.reverie.app.data.settings.SettingsRepository
import com.reverie.app.data.upload.MediaAsset
import com.reverie.app.di.ImageModule
import com.reverie.app.ui.theme.ReverieTheme
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import okhttp3.OkHttpClient
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowDialog

private const val GREEN = 0xFF2E7D32.toInt()
private const val BLUE = 0xFF1565C0.toInt()

/** Videos in the picker grid and the upload list, loading through the app's own image loader. */
@RunWith(RobolectricTestRunner::class)
// Native graphics, so pictures are decoded and drawn for real.
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], application = android.app.Application::class, qualifiers = "w400dp-h800dp")
class UploadVideoThumbnailTest {
    @get:Rule
    val compose = createComposeRule()

    private val context: Context = ApplicationProvider.getApplicationContext()
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Unconfined)
    private lateinit var media: FakeThumbnailProvider
    private lateinit var screen: View
    private var placeholderColour = 0

    @Before fun setUp() {
        media = Robolectric.buildContentProvider(FakeThumbnailProvider::class.java).create(MediaStore.AUTHORITY).get()
        val serverUrl = ServerUrlProvider(SettingsRepository(context), scope)
        Coil.setImageLoader(ImageModule.provideImageLoader(context, serverUrl, PrivateDocumentStore(), OkHttpClient()))
    }

    @After fun tearDown() {
        Coil.setImageLoader(ImageLoader(context))
        scope.cancel()
    }

    @Test fun `a video shows its frame in the picker, as a photo shows its picture`() {
        media.photos[1] = BLUE
        media.thumbnails[2] = GREEN

        showPicker(asset(1, isVideo = false, name = "photo.png"), asset(2, isVideo = true, name = "clip.mp4"))

        awaitTile("photo.png", BLUE)
        awaitTile("clip.mp4", GREEN)
    }

    @Test fun `a video with no frame anywhere shows a placeholder in the picker`() {
        showPicker(asset(3, isVideo = true, name = "broken.mp4"))

        compose.waitUntil(timeoutMillis = 5_000) { media.thumbnailRequests.isNotEmpty() }
        compose.waitForIdle()

        awaitTile("broken.mp4", placeholderColour)
        compose.onNodeWithContentDescription("Video", useUnmergedTree = true).assertExists()
    }

    @Test fun `the upload list shows a video's frame`() {
        media.thumbnails[2] = GREEN

        show { FileRow(PickedFile(videoUri(2), "clip.mp4", "video/mp4", 4_200_000)) }

        // The row's 44dp picture starts 14dp in; this is a point inside it.
        compose.waitUntil(timeoutMillis = 5_000) {
            val name = compose.onNodeWithText("clip.mp4").fetchSemanticsNode().boundsInRoot
            draw(screen).getPixel(20, name.bottom.toInt()) == GREEN
        }
    }

    @Test fun `only photos and videos have a picture in the upload list`() {
        val uri = videoUri(2)

        assertEquals(uri, toThumbnailModel(uri, "image/jpeg"))
        assertEquals(VideoThumbnail(uri), toThumbnailModel(uri, "video/quicktime"))
        assertNull(toThumbnailModel(uri, "application/pdf"))
        assertNull(toThumbnailModel(uri, null))
    }

    /** As the picker's query names them: items of the generic "file" collection. */
    private fun videoUri(id: Long): Uri = MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL, id)

    private fun asset(id: Long, isVideo: Boolean, name: String) = MediaAsset(videoUri(id), isVideo, name)

    private fun show(content: @Composable () -> Unit) = compose.setContent {
        screen = LocalView.current
        ReverieTheme {
            placeholderColour = MaterialTheme.colorScheme.surfaceContainerHighest.toArgb()
            content()
        }
    }

    private fun showPicker(vararg assets: MediaAsset) =
        show { MediaPickerSheet(loadMedia = { assets.toList() }, onConfirm = {}, onDismiss = {}) }

    @Composable
    private fun FileRow(file: PickedFile) =
        UploadFileRow(file, finding = null, folderName = "", uploadAnyway = false, onUploadAnyway = {}, isFirst = true, isLast = true)

    private fun draw(view: View): Bitmap =
        Bitmap.createBitmap(view.width, view.height, Bitmap.Config.ARGB_8888).also { view.draw(Canvas(it)) }

    /** The colour a quarter of the way down a tile of the sheet, which lives in a window of its own. */
    private fun tileColour(name: String): Int {
        val tile = compose.onNodeWithContentDescription(name).fetchSemanticsNode().boundsInWindow
        val sheet = draw(ShadowDialog.getLatestDialog().window!!.decorView)
        return sheet.getPixel(tile.center.x.toInt(), (tile.top + tile.height / 4).toInt())
    }

    private fun awaitTile(name: String, colour: Int) =
        compose.waitUntil("$name is drawn", timeoutMillis = 5_000) { runCatching { tileColour(name) }.getOrNull() == colour }
}
