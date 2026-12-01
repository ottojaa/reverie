package com.reverie.app.data.image

import android.content.ComponentName
import android.content.Context
import android.content.IntentFilter
import android.content.pm.ProviderInfo
import android.graphics.Bitmap
import android.graphics.drawable.BitmapDrawable
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.MediaStore
import androidx.test.core.app.ApplicationProvider
import coil.fetch.DrawableResult
import coil.request.Options
import coil.size.Size
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.launch
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.shadows.ShadowMediaMetadataRetriever
import org.robolectric.shadows.util.DataSource
import java.util.concurrent.TimeUnit

private const val DOCUMENTS = "com.example.documents"
private const val GREEN = 0xFF2E7D32.toInt()
private const val RED = 0xFFC62828.toInt()
private const val TILE = 100

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], application = android.app.Application::class)
class VideoThumbnailsTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val fileInMediaStore = MediaStore.Files.getContentUri(MediaStore.VOLUME_EXTERNAL, 7)
    private val videoInMediaStore = MediaStore.Video.Media.getContentUri(MediaStore.VOLUME_EXTERNAL).buildUpon().appendPath("7").build()
    private val document = DocumentsContract.buildDocumentUri(DOCUMENTS, "7")
    private val shared = Uri.parse("content://com.example.share/video/7")
    private lateinit var media: FakeThumbnailProvider
    private lateinit var documents: FakeThumbnailProvider

    @Before fun setUp() {
        media = Robolectric.buildContentProvider(FakeThumbnailProvider::class.java).create(MediaStore.AUTHORITY).get()
        documents = Robolectric.buildContentProvider(FakeThumbnailProvider::class.java).create(DOCUMENTS).get()
        registerDocumentsProvider()
    }

    @After fun tearDown() = ShadowMediaMetadataRetriever.reset()

    @Test fun `each kind of address has its own first source, and the video file last`() {
        assertEquals(listOf(ThumbnailSource.MEDIA_STORE, ThumbnailSource.VIDEO_FILE), thumbnailSources(fileInMediaStore, false))
        assertEquals(listOf(ThumbnailSource.DOCUMENT_PROVIDER, ThumbnailSource.VIDEO_FILE), thumbnailSources(document, true))
        assertEquals(listOf(ThumbnailSource.VIDEO_FILE), thumbnailSources(shared, false))
    }

    @Test fun `a file in MediaStore is asked for as a video`() {
        assertEquals(videoInMediaStore, toVideoCollectionUri(fileInMediaStore))
        assertEquals(videoInMediaStore, toVideoCollectionUri(videoInMediaStore))
    }

    @Test fun `MediaStore's thumbnail comes first`() {
        media.thumbnails[7] = GREEN
        addFrameInFile(fileInMediaStore, RED)

        assertEquals(GREEN, fetchColour(fileInMediaStore))
        assertEquals(listOf(videoInMediaStore), media.thumbnailRequests)
    }

    @Test fun `a documents provider's thumbnail comes first`() {
        documents.thumbnails[7] = GREEN
        addFrameInFile(document, RED)

        assertEquals(GREEN, fetchColour(document))
    }

    @Test fun `without a thumbnail from its provider, a frame is read from the video`() {
        listOf(fileInMediaStore, document, shared).forEach { uri ->
            addFrameInFile(uri, RED)

            assertEquals(uri.toString(), RED, fetchColour(uri))
        }
    }

    @Test fun `a video with no frame anywhere fails to load`() {
        assertThrows(IllegalStateException::class.java) { fetchColour(fileInMediaStore) }
    }

    @Test fun `cancelling the load cancels the thumbnail request`() = runBlocking {
        media.stalls = true
        val loading = launch(Dispatchers.Default) { fetcher(fileInMediaStore).fetch() }
        assertTrue(media.stalledRequest.await(5, TimeUnit.SECONDS))

        loading.cancelAndJoin()

        assertEquals(0, media.cancelledRequest.count)
    }

    private fun fetcher(uri: Uri) = VideoThumbnailFetcher(uri, Options(context, size = Size(TILE, TILE)))

    private fun fetchColour(uri: Uri): Int {
        val result = runBlocking { fetcher(uri).fetch() } as DrawableResult
        val bitmap = (result.drawable as BitmapDrawable).bitmap
        return bitmap.getPixel(bitmap.width / 2, bitmap.height / 4)
    }

    private fun addFrameInFile(uri: Uri, colour: Int) {
        val frame = Bitmap.createBitmap(32, 32, Bitmap.Config.ARGB_8888).apply { eraseColor(colour) }
        ShadowMediaMetadataRetriever.addScaledFrame(DataSource.toDataSource(context, uri), -1, 2 * TILE, 2 * TILE, frame)
    }

    private fun registerDocumentsProvider() {
        val component = ComponentName(context.packageName, FakeThumbnailProvider::class.java.name)
        val info = ProviderInfo().apply {
            packageName = component.packageName
            name = component.className
            authority = DOCUMENTS
        }
        shadowOf(context.packageManager).addOrUpdateProvider(info)
        shadowOf(context.packageManager).addIntentFilterForProvider(component, IntentFilter(DocumentsContract.PROVIDER_INTERFACE))
    }
}
