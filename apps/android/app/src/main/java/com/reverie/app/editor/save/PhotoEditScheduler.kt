package com.reverie.app.editor.save

import android.content.Context
import androidx.work.Constraints
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.OutOfQuotaPolicy
import androidx.work.WorkManager
import dagger.hilt.android.qualifiers.ApplicationContext
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.filterNotNull
import kotlinx.coroutines.flow.map
import java.util.UUID
import javax.inject.Inject
import javax.inject.Singleton

/** Starts saves and reports how they are going. A save is one unique piece of work per document. */
@Singleton
class PhotoEditScheduler @Inject constructor(@ApplicationContext context: Context) {
    private val workManager = WorkManager.getInstance(context)

    /** Queues [job] and returns the id to [observe]. A second save of the same document waits for the first. */
    fun enqueue(job: PhotoEditJob): UUID {
        val request = OneTimeWorkRequestBuilder<PhotoEditWorker>()
            .setInputData(job.toData())
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
            .setExpedited(OutOfQuotaPolicy.RUN_AS_NON_EXPEDITED_WORK_REQUEST)
            .build()
        workManager.enqueueUniqueWork(WORK_PREFIX + job.documentId, androidx.work.ExistingWorkPolicy.APPEND_OR_REPLACE, request)
        return request.id
    }

    fun observe(id: UUID): Flow<SaveProgress> =
        workManager.getWorkInfoByIdFlow(id).filterNotNull().map(PhotoEditWork::progressOf)

    fun cancel(id: UUID) {
        workManager.cancelWorkById(id)
    }

    private companion object {
        const val WORK_PREFIX = "photo-edit-"
    }
}
