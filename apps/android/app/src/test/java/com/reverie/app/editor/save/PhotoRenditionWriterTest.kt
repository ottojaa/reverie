package com.reverie.app.editor.save

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import androidx.exifinterface.media.ExifInterface
import com.reverie.app.editor.recipe.PhotoEditCrop
import com.reverie.app.editor.recipe.PhotoEditRecipe
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.io.File
import java.nio.file.Files

/** The whole save pipeline on real files: decode in bands, render, encode in strips, copy the EXIF. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class)
class PhotoRenditionWriterTest {
    private lateinit var dir: File

    @Before fun setUp() {
        dir = Files.createTempDirectory("rendition").toFile()
    }

    @After fun tearDown() {
        dir.deleteRecursively()
    }

    /** A 60 x 40 photo, left half red and right half blue, stored rotated (EXIF 6) with a camera's tags. */
    private fun photo(format: Bitmap.CompressFormat, name: String): File {
        val bitmap = Bitmap.createBitmap(60, 40, Bitmap.Config.ARGB_8888)
        for (y in 0 until 40) for (x in 0 until 60) bitmap.setPixel(x, y, if (x < 30) Color.RED else Color.BLUE)
        val file = File(dir, name)
        file.outputStream().use { bitmap.compress(format, 95, it) }
        ExifInterface(file.path).apply {
            setAttribute(ExifInterface.TAG_DATETIME_ORIGINAL, "2026:11:05 14:03:09")
            setAttribute(ExifInterface.TAG_MAKE, "Reverie")
            setAttribute(ExifInterface.TAG_MODEL, "Test camera")
            setAttribute(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_ROTATE_90.toString())
            saveAttributes()
        }
        return file
    }

    private fun sizeOf(file: File): Pair<Int, Int> {
        val bitmap = BitmapFactory.decodeFile(file.path)
        assertNotNull("The rendition must decode", bitmap)
        return bitmap.width to bitmap.height
    }

    private fun work() = File(dir, "work").apply { mkdirs() }

    @Test fun `a JPEG rendition has the upright size, the original's EXIF and a normal orientation`() {
        val rendition = PhotoRenditionWriter.write(photo(Bitmap.CompressFormat.JPEG, "in.jpg"), "image/jpeg", PhotoEditRecipe.NONE, work())

        assertEquals("image/jpeg", rendition.mimeType)
        // Stored 60 x 40 with a quarter turn: upright it is 40 wide and 60 tall.
        assertEquals(40 to 60, rendition.width to rendition.height)
        assertEquals(40 to 60, sizeOf(rendition.file))
        val exif = ExifInterface(rendition.file.path)
        assertEquals("2026:11:05 14:03:09", exif.getAttribute(ExifInterface.TAG_DATETIME_ORIGINAL))
        assertEquals("Test camera", exif.getAttribute(ExifInterface.TAG_MODEL))
        assertEquals(ExifInterface.ORIENTATION_NORMAL, exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, 0))
    }

    @Test fun `a crop shrinks the rendition and the work files do not outlive the call`() {
        val recipe = PhotoEditRecipe.NONE.copy(crop = PhotoEditCrop(0.0, 0.0, 0.5, 0.5))
        val rendition = PhotoRenditionWriter.write(photo(Bitmap.CompressFormat.JPEG, "in.jpg"), "image/jpeg", recipe, work())

        assertEquals(20 to 30, rendition.width to rendition.height)
        assertTrue(!File(work(), "spool").exists())
    }

    @Test fun `a PNG stays a PNG with its EXIF copied`() {
        val rendition = PhotoRenditionWriter.write(photo(Bitmap.CompressFormat.PNG, "in.png"), "image/png", PhotoEditRecipe.NONE, work())

        assertEquals("image/png", rendition.mimeType)
        assertEquals("png", rendition.extension)
        assertEquals(40 to 60, sizeOf(rendition.file))
        assertEquals("Test camera", ExifInterface(rendition.file.path).getAttribute(ExifInterface.TAG_MODEL))
    }

    @Test fun `progress rises to a hundred percent`() {
        val seen = mutableListOf<Int>()
        PhotoRenditionWriter.write(photo(Bitmap.CompressFormat.JPEG, "in.jpg"), "image/jpeg", PhotoEditRecipe.NONE, work(), onProgress = { seen += it })

        assertEquals(100, seen.last())
        assertEquals(seen.sorted(), seen)
    }
}
