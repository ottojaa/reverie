package com.reverie.app.editor.session

import org.junit.Assert.assertEquals
import org.junit.Test

class EditedCopyNameTest {
    @Test fun `the copy takes the extension of what it is`() {
        assertEquals("IMG_1 (edited).jpg", EditedCopyName.of("IMG_1.heic", "image/jpeg"))
        assertEquals("shot (edited).png", EditedCopyName.of("shot.png", "image/png"))
    }

    @Test fun `a name with dots or none keeps its stem`() {
        assertEquals("trip.2026.08 (edited).jpg", EditedCopyName.of("trip.2026.08.jpeg", "image/jpeg"))
        assertEquals("scan (edited).jpg", EditedCopyName.of("scan", "image/jpeg"))
        assertEquals(".hidden (edited).jpg", EditedCopyName.of(".hidden", "image/jpeg"))
    }
}
