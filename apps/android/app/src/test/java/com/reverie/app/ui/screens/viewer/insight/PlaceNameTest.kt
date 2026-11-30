package com.reverie.app.ui.screens.viewer.insight

import com.reverie.app.data.api.model.DocumentPhotoMetadata
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PlaceNameTest {
    @Test
    fun `shows the server's place`() {
        val photo = DocumentPhotoMetadata(city = "Helsinki", country = "Finland", place = "Oulunkylä, Helsinki")

        assertEquals("Oulunkylä, Helsinki", placeName(photo))
    }

    @Test
    fun `falls back to city and country without one`() {
        assertEquals("Helsinki, Finland", placeName(DocumentPhotoMetadata(city = "Helsinki", country = "Finland")))
        assertEquals("Finland", placeName(DocumentPhotoMetadata(country = "Finland", place = "")))
    }

    @Test
    fun `has no name for a photo with none`() {
        assertNull(placeName(DocumentPhotoMetadata(latitude = 60.2295, longitude = 24.9655)))
    }
}
