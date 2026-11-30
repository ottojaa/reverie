package com.reverie.app.data.backup

import kotlinx.serialization.Serializable

/**
 * What the backup under way has done so far. A backup takes as many passes as it needs, so this is
 * stored, and cleared once a pass finds nothing left to do.
 */
@Serializable
data class BackupTally(
    val uploaded: Int = 0,
    /** Files whose content the library already held. */
    val skipped: Int = 0,
    /** The files that failed and have not got through since. */
    val failedIds: Set<Long> = emptySet(),
) {
    val failed: Int get() = failedIds.size
    val done: Int get() = uploaded + skipped + failed

    fun withUploaded(mediaId: Long) = copy(uploaded = uploaded + 1, failedIds = failedIds - mediaId)

    fun withSkipped(mediaId: Long) = copy(skipped = skipped + 1, failedIds = failedIds - mediaId)

    fun withFailed(mediaId: Long) = copy(failedIds = failedIds + mediaId)

    /** How far the backup is with [ahead] still to work on. A file among them that failed already counts as done. */
    fun countWith(ahead: Collection<BackupMedia>) = BackupCount(done, done + ahead.count { it.id !in failedIds })
}

/** [done] of the [total] files in a backup. */
data class BackupCount(val done: Int, val total: Int)

/** The file shown as going up; [percent] is null until the transfer says how far it is. */
data class CurrentUpload(val name: String, val percent: Int? = null)

/** Where a pass at work is up to. */
data class BackupProgress(val tally: BackupTally, val total: Int, val current: CurrentUpload? = null) {
    val count: BackupCount get() = BackupCount(tally.done, total)
}
