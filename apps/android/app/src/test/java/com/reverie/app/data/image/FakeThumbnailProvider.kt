package com.reverie.app.data.image

import android.content.ContentProvider
import android.content.ContentResolver
import android.content.ContentValues
import android.content.res.AssetFileDescriptor
import android.database.Cursor
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.net.Uri
import android.os.Bundle
import android.os.CancellationSignal
import android.os.ParcelFileDescriptor
import java.io.File
import java.io.FileNotFoundException
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * Stands in for MediaStore as Android 10 has it, or for a documents provider, under the authority it is
 * created with. Opening an item gives its own bytes: a PNG for the ids in [photos], something no image
 * decoder reads for the rest, which are videos. A thumbnail is served only for the ids in [thumbnails], and
 * never through MediaStore's generic "file" collection.
 */
class FakeThumbnailProvider : ContentProvider() {
    val photos = mutableMapOf<Long, Int>()
    val thumbnails = mutableMapOf<Long, Int>()

    /** The URIs a thumbnail was asked for, in order. */
    val thumbnailRequests = mutableListOf<Uri>()

    /** Set to keep a thumbnail request waiting until its caller cancels it. */
    var stalls = false
    val stalledRequest = CountDownLatch(1)
    val cancelledRequest = CountDownLatch(1)

    override fun onCreate() = true

    override fun getType(uri: Uri): String = if (id(uri) in photos) "image/png" else "video/mp4"

    override fun openFile(uri: Uri, mode: String): ParcelFileDescriptor {
        val colour = photos[id(uri)] ?: return toDescriptor(byteArrayOf(0, 0, 0, 24, 102, 116, 121, 112))
        return toDescriptor(picture(colour))
    }

    override fun openTypedAssetFile(uri: Uri, mimeTypeFilter: String, opts: Bundle?, signal: CancellationSignal?): AssetFileDescriptor? {
        val wantsThumbnail = mimeTypeFilter.startsWith("image/") && opts?.containsKey(ContentResolver.EXTRA_SIZE) == true
        // A plain open arrives here too.
        if (!wantsThumbnail) return super.openTypedAssetFile(uri, mimeTypeFilter, opts, signal)
        synchronized(thumbnailRequests) { thumbnailRequests += uri }
        if (stalls) stallUntilCancelled(signal)
        val colour = thumbnails[id(uri)]?.takeUnless { "file" in uri.pathSegments }
            ?: throw FileNotFoundException("No thumbnail: $uri")
        return AssetFileDescriptor(toDescriptor(picture(colour)), 0, AssetFileDescriptor.UNKNOWN_LENGTH)
    }

    private fun stallUntilCancelled(signal: CancellationSignal?) {
        signal?.setOnCancelListener { cancelledRequest.countDown() }
        stalledRequest.countDown()
        cancelledRequest.await(5, TimeUnit.SECONDS)
    }

    private fun id(uri: Uri): Long = uri.lastPathSegment?.toLong() ?: -1

    /** A 16:9 frame in one colour, with a darker band so a crop is visible. */
    private fun picture(colour: Int): ByteArray {
        val bitmap = Bitmap.createBitmap(640, 360, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(colour)
        canvas.drawRect(0f, 270f, 640f, 360f, Paint().apply { color = 0x66000000 })
        val out = java.io.ByteArrayOutputStream()
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, out)
        return out.toByteArray()
    }

    private fun toDescriptor(bytes: ByteArray): ParcelFileDescriptor {
        val file = File.createTempFile("media", null, context!!.cacheDir).apply { writeBytes(bytes) }
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY)
    }

    override fun query(uri: Uri, projection: Array<out String>?, selection: String?, args: Array<out String>?, sort: String?): Cursor? = null
    override fun insert(uri: Uri, values: ContentValues?): Uri? = null
    override fun delete(uri: Uri, selection: String?, args: Array<out String>?) = 0
    override fun update(uri: Uri, values: ContentValues?, selection: String?, args: Array<out String>?) = 0
}
