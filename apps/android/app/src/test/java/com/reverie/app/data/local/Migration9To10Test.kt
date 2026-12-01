package com.reverie.app.data.local

import android.content.Context
import android.database.sqlite.SQLiteDatabase
import androidx.room.Room
import androidx.test.core.app.ApplicationProvider
import com.reverie.app.data.local.entity.CachedFileEntity
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

/** A version 9 database, built as that version declared it, opened by the current one. */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], application = android.app.Application::class)
class Migration9To10Test {

    private val context: Context = ApplicationProvider.getApplicationContext()
    private var database: ReverieDatabase? = null

    @After fun tearDown() {
        database?.close()
    }

    private fun createVersion9(vararg rows: String) {
        val file = context.getDatabasePath(NAME).apply { parentFile?.mkdirs() }
        SQLiteDatabase.openOrCreateDatabase(file, null).use { db ->
            (VERSION_9 + rows).forEach(db::execSQL)
            db.version = 9
        }
    }

    /** No destructive fallback: a migration that leaves the wrong schema fails the open. */
    private fun open(): ReverieDatabase =
        Room.databaseBuilder(context, ReverieDatabase::class.java, NAME)
            .addMigrations(Migration9To10)
            .allowMainThreadQueries()
            .build()
            .also { database = it }

    @Test fun `cached documents and files survive, with no hash yet`() = runBlocking {
        createVersion9(
            "INSERT INTO documents (id, originalFilename, mimeType, sizeBytes, ocrStatus, thumbnailStatus, llmStatus, " +
                "createdAt, updatedAt, cachedAt, lastAccessedAt, city) " +
                "VALUES ('d1', 'a.jpg', 'image/jpeg', 1, 'COMPLETE', 'COMPLETE', 'COMPLETE', 'c', 'u', 7, 7, 'Oulu')",
            "INSERT INTO cached_files VALUES ('d1', 'd1', 4096, 'image/jpeg', 7)",
            "INSERT INTO cached_files VALUES ('d2', 'd2', 100, 'application/pdf', 8)",
            "INSERT INTO upload_tasks VALUES ('s1', NULL, NULL, 'uploading', 7)",
        )

        val migrated = open()

        val document = migrated.documentDao().getById("d1")!!
        assertEquals(listOf("a.jpg", "Oulu", ""), listOf(document.originalFilename, document.city, document.fileHash))
        assertFalse(document.isEdited)
        val files = listOf("d1", "d2").map { migrated.cachedFileDao().get(it)!! }
        assertEquals(listOf(4096L, 100L), files.map { it.sizeBytes })
        assertEquals(listOf("", ""), files.map { it.fileHash })
        assertEquals("s1", migrated.uploadDao().getTask("s1")!!.sessionId)
    }

    @Test fun `the new columns can be written and read back`() = runBlocking {
        createVersion9()
        val migrated = open()

        migrated.cachedFileDao().upsert(CachedFileEntity("d1", "d1", 5, "image/png", 9, fileHash = "abc123"))
        migrated.documentDao().upsertAll(listOf(sampleDocument("d1", hash = "abc123", edited = true)))

        assertEquals("abc123", migrated.cachedFileDao().get("d1")!!.fileHash)
        assertEquals("abc123", migrated.documentDao().fileHashOf("d1"))
        assertTrue(migrated.documentDao().observeById("d1").first()!!.isEdited)
    }

    private fun sampleDocument(id: String, hash: String, edited: Boolean) =
        com.reverie.app.data.local.entity.DocumentEntity(
            id = id, folderId = null, originalFilename = "a.png", mimeType = "image/png", sizeBytes = 1, width = null,
            height = null, durationSeconds = null, thumbnailBlurhash = null, documentCategory = null, extractedDate = null,
            ocrStatus = "COMPLETE", thumbnailStatus = "COMPLETE", llmStatus = "COMPLETE", llmSummary = null,
            llmMetadataJson = null, llmProcessedAt = null, llmTokenCount = null, photoMetadataJson = null, takenAt = null,
            city = null, createdAt = "c", updatedAt = "u", cachedAt = 1, lastAccessedAt = 1, fileHash = hash, isEdited = edited,
        )

    private companion object {
        const val NAME = "migration-9-test.db"

        val VERSION_9 = listOf(
            "CREATE TABLE IF NOT EXISTS `documents` (`id` TEXT NOT NULL, `folderId` TEXT, `originalFilename` TEXT NOT NULL, `mimeType` TEXT NOT NULL, `sizeBytes` INTEGER NOT NULL, `width` INTEGER, `height` INTEGER, `durationSeconds` REAL, `thumbnailBlurhash` TEXT, `documentCategory` TEXT, `extractedDate` TEXT, `ocrStatus` TEXT NOT NULL, `thumbnailStatus` TEXT NOT NULL, `llmStatus` TEXT NOT NULL, `llmSummary` TEXT, `llmMetadataJson` TEXT, `llmProcessedAt` TEXT, `llmTokenCount` INTEGER, `photoMetadataJson` TEXT, `takenAt` TEXT, `createdAt` TEXT NOT NULL, `updatedAt` TEXT NOT NULL, `cachedAt` INTEGER NOT NULL, `lastAccessedAt` INTEGER NOT NULL, `city` TEXT, PRIMARY KEY(`id`))",
            "CREATE INDEX IF NOT EXISTS `index_documents_folderId` ON `documents` (`folderId`)",
            "CREATE INDEX IF NOT EXISTS `index_documents_lastAccessedAt` ON `documents` (`lastAccessedAt`)",
            "CREATE INDEX IF NOT EXISTS `index_documents_createdAt` ON `documents` (`createdAt`)",
            "CREATE TABLE IF NOT EXISTS `folders` (`id` TEXT NOT NULL, `parentId` TEXT, `name` TEXT NOT NULL, `path` TEXT NOT NULL, `description` TEXT, `emoji` TEXT, `sortOrder` INTEGER NOT NULL, `isPrivate` INTEGER NOT NULL, `lockId` TEXT, `locked` INTEGER NOT NULL, `imageCount` INTEGER NOT NULL, `videoCount` INTEGER NOT NULL, `fileCount` INTEGER NOT NULL, `createdAt` TEXT NOT NULL, `updatedAt` TEXT NOT NULL, `cachedAt` INTEGER NOT NULL, PRIMARY KEY(`id`))",
            "CREATE INDEX IF NOT EXISTS `index_folders_parentId` ON `folders` (`parentId`)",
            "CREATE TABLE IF NOT EXISTS `search_history` (`query` TEXT NOT NULL, `lastUsedAt` INTEGER NOT NULL, `useCount` INTEGER NOT NULL, PRIMARY KEY(`query`))",
            "CREATE TABLE IF NOT EXISTS `cached_files` (`documentId` TEXT NOT NULL, `relativePath` TEXT NOT NULL, `sizeBytes` INTEGER NOT NULL, `mimeType` TEXT NOT NULL, `lastAccessedAt` INTEGER NOT NULL, PRIMARY KEY(`documentId`))",
            "CREATE TABLE IF NOT EXISTS `upload_tasks` (`sessionId` TEXT NOT NULL, `folderId` TEXT, `conflictStrategy` TEXT, `status` TEXT NOT NULL, `createdAt` INTEGER NOT NULL, PRIMARY KEY(`sessionId`))",
            "CREATE TABLE IF NOT EXISTS `upload_items` (`id` TEXT NOT NULL, `sessionId` TEXT NOT NULL, `stagedPath` TEXT NOT NULL, `displayName` TEXT NOT NULL, `mimeType` TEXT NOT NULL, `sizeBytes` INTEGER NOT NULL, `status` TEXT NOT NULL, `progress` INTEGER NOT NULL, `errorMessage` TEXT, `documentId` TEXT, PRIMARY KEY(`id`))",
            "CREATE INDEX IF NOT EXISTS `index_upload_items_sessionId` ON `upload_items` (`sessionId`)",
            "CREATE TABLE IF NOT EXISTS `backup_ledger` (`mediaId` INTEGER NOT NULL, `sha256` TEXT NOT NULL, `documentId` TEXT, `outcome` TEXT NOT NULL, `handledAt` INTEGER NOT NULL, PRIMARY KEY(`mediaId`))",
            "CREATE TABLE IF NOT EXISTS `backup_retry` (`mediaId` INTEGER NOT NULL, `failures` INTEGER NOT NULL, `cutOffs` INTEGER NOT NULL, `nextAttemptAt` INTEGER NOT NULL, `lastError` TEXT, PRIMARY KEY(`mediaId`))",
            "CREATE TABLE IF NOT EXISTS room_master_table (id INTEGER PRIMARY KEY,identity_hash TEXT)",
            "INSERT OR REPLACE INTO room_master_table (id,identity_hash) VALUES(42, 'version-9')",
        )
    }
}
