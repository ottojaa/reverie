package com.reverie.app.ui.screens.search

import com.reverie.app.data.api.ReverieApiException
import com.reverie.app.data.api.model.SearchHit
import com.reverie.app.data.repository.SearchRepository
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/** The error code of a server with no language model set up. */
private const val NO_MODEL_CODE = "LLM_UNAVAILABLE"

private const val NO_MODEL_MESSAGE = "Search harder needs a language model, and none is set up on this server."

private const val FAILED_MESSAGE = "Search harder failed. Try again."

/** One "Search harder" run. */
sealed interface HarderRun {
    data object Idle : HarderRun

    data object Running : HarderRun

    data class Answered(val results: List<SearchHit>) : HarderRun

    /** [isUnavailable]: this server cannot run one at all, so trying again is pointless. */
    data class Failed(val message: String, val isUnavailable: Boolean) : HarderRun
}

/**
 * "Search harder": a paid search the server plans with a language model, for what plain search does not
 * find. It runs only when asked to, and its answer holds until [drop].
 */
class SearchHarderController(
    private val repository: SearchRepository,
    private val scope: CoroutineScope,
) {
    private val _run = MutableStateFlow<HarderRun>(HarderRun.Idle)
    val run: StateFlow<HarderRun> = _run.asStateFlow()

    private var job: Job? = null

    /** Whether a run is under way. */
    val isRunning: Boolean get() = _run.value == HarderRun.Running

    /** Runs one for [ask]; does nothing while one is already under way. */
    fun start(ask: SearchAsk) {
        if (isRunning) return
        _run.value = HarderRun.Running
        job = scope.launch { _run.value = fetchRun(ask) }
    }

    /** Back to no run. One under way is cancelled, so its answer never lands. */
    fun drop() {
        job?.cancel()
        _run.value = HarderRun.Idle
    }

    private suspend fun fetchRun(ask: SearchAsk): HarderRun = try {
        val response = repository.searchHarder(ask.query, ask.scope)
        HarderRun.Answered(response.results.distinctBy { it.dedupeKey })
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        toFailedRun(e)
    }

    private fun toFailedRun(error: Exception): HarderRun.Failed {
        val isUnavailable = (error as? ReverieApiException.Http)?.code == NO_MODEL_CODE

        return HarderRun.Failed(if (isUnavailable) NO_MODEL_MESSAGE else FAILED_MESSAGE, isUnavailable)
    }
}
