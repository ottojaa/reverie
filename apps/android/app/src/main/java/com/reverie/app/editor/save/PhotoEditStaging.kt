package com.reverie.app.editor.save

import android.content.Context
import dagger.hilt.android.qualifiers.ApplicationContext
import java.io.File
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

/**
 * The folder the editor keeps its working files in: the photo being edited, and what a save makes from it (the
 * spooled pixels and the rendition). It is under the app's no-backup files, so none of it reaches a backup, and it is
 * not the file cache, whose files can be evicted or wiped while a save is still reading them.
 *
 * Each editing session and each save has a folder of its own, so one can be deleted without touching another.
 */
@Singleton
class PhotoEditStaging @Inject constructor(@ApplicationContext context: Context) {
    private val root = File(context.noBackupFilesDir, ROOT_NAME)

    /** A new, empty folder for the editor of [documentId]. Older folders of that editor are removed. */
    fun newSessionDir(documentId: String): File {
        root.listFiles { file -> file.name.startsWith(SESSION_PREFIX) }?.forEach { it.deleteRecursively() }
        return File(root, SESSION_PREFIX + documentId + "-" + UUID.randomUUID()).also { it.mkdirs() }
    }

    /** A new, empty folder for one save, which its worker deletes when it ends. */
    fun newJobDir(): File {
        removeAbandonedJobDirs()
        return File(root, JOB_PREFIX + UUID.randomUUID()).also { it.mkdirs() }
    }

    /** A save that was never picked up again (its worker lost its input) leaves a folder; a week is long past any retry. */
    private fun removeAbandonedJobDirs() {
        val oldest = System.currentTimeMillis() - ABANDONED_AFTER_MS
        root.listFiles { file -> file.name.startsWith(JOB_PREFIX) && file.lastModified() < oldest }?.forEach { it.deleteRecursively() }
    }

    /** Removes every working file: on logout, when private photos must not stay on the disk. */
    fun clear() {
        root.deleteRecursively()
    }

    private companion object {
        const val ROOT_NAME = "photo-edit"
        const val SESSION_PREFIX = "session-"
        const val JOB_PREFIX = "job-"
        const val ABANDONED_AFTER_MS = 7L * 24 * 60 * 60 * 1000
    }
}
