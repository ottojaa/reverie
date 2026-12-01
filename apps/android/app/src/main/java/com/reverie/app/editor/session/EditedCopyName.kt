package com.reverie.app.editor.session

/** The file name of a saved copy: the original's name with " (edited)" before the extension the rendition has. */
object EditedCopyName {
    fun of(filename: String, renditionMimeType: String): String {
        val dot = filename.lastIndexOf('.')
        val stem = if (dot > 0) filename.substring(0, dot) else filename
        val extension = if (renditionMimeType == "image/png") "png" else "jpg"
        return "$stem (edited).$extension"
    }
}
