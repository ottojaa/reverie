package com.reverie.app.data.trim

import com.reverie.app.data.api.model.JobDto
import com.reverie.app.data.realtime.DocumentJobEvents
import kotlinx.coroutines.CoroutineScope

/** A follower for screens that are not about trimming: it is never asked to follow anything, and finds no job if it is. */
fun idleTrimJobs(events: DocumentJobEvents, scope: CoroutineScope) = TrimJobFollower(
    object : TrimJobSource {
        override suspend fun fetchJob(jobId: String): JobDto? = null

        override suspend fun reloadDocument(documentId: String) = Unit
    },
    events,
    scope,
)
