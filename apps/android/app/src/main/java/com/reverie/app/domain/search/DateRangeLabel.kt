package com.reverie.app.domain.search

import java.time.LocalDate
import java.time.YearMonth

/**
 * The label of a date filter value: the shortest one that is still exactly true. Kotlin port of
 * formatDateRange in libs/shared/src/helpers/formatting.ts, whose doc comment is the rule table; both
 * run libs/shared/src/fixtures/date-range-labels.json. A value in no known form, or a years or months
 * range that runs backwards, is shown as written.
 */
fun formatDateRange(raw: String): String =
    RELATIVE_DATE_LABELS[raw] ?: toWholeMonths(raw)?.let(::formatMonthSpan) ?: formatDays(raw)

private val RELATIVE_DATE_LABELS = mapOf(
    "today" to "Today",
    "yesterday" to "Yesterday",
    "last-week" to "This week",
    "last-month" to "This month",
    "last-year" to "This year",
)

// English whatever the phone's language, like the rest of the app's filter labels.
private val MONTH_NAMES = listOf("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")

private val WHOLE_YEARS = Regex("(\\d{4})(?:-(\\d{4}))?")
private val WHOLE_MONTHS = Regex("(\\d{4}-\\d{2})\\.\\.(\\d{4}-\\d{2})")
private val FROM_FIRST_OF_MONTH = Regex("(\\d{4}-\\d{2})-01\\.\\.(\\d{4}-\\d{2})-(\\d{2})")
private val DAY_OR_DAY_RANGE = Regex("(\\d{4}-\\d{2}-\\d{2})(?:\\.\\.(\\d{4}-\\d{2}-\\d{2}))?")

/** A run of whole calendar months, both ends included. */
private data class MonthSpan(val from: YearMonth, val to: YearMonth)

/** A `YYYY-MM` string as a month, or null when there is no such month. */
private fun toYearMonth(value: String): YearMonth? = runCatching { YearMonth.parse(value) }.getOrNull()

/** The span between two `YYYY-MM` months; null when either doesn't exist or they run backwards. */
private fun toMonthSpan(first: String, last: String): MonthSpan? {
    val from = toYearMonth(first) ?: return null
    val to = toYearMonth(last) ?: return null

    return if (from <= to) MonthSpan(from, to) else null
}

/** The whole months a date value covers exactly, or null when it covers anything else. */
private fun toWholeMonths(raw: String): MonthSpan? {
    WHOLE_YEARS.matchEntire(raw)?.let { years ->
        val (first, last) = years.destructured

        return toMonthSpan("$first-01", "${last.ifEmpty { first }}-12")
    }
    WHOLE_MONTHS.matchEntire(raw)?.let { months ->
        val (first, last) = months.destructured

        return toMonthSpan(first, last)
    }
    val (first, last, lastDay) = FROM_FIRST_OF_MONTH.matchEntire(raw)?.destructured ?: return null

    return toMonthSpan(first, last)?.takeIf { lastDay.toInt() == it.to.lengthOfMonth() }
}

private fun formatMonthSpan(span: MonthSpan): String {
    val (from, to) = span
    if (from.monthValue == 1 && to.monthValue == 12) {
        return if (from.year == to.year) "${from.year}" else "${from.year}–${to.year}"
    }
    val first = MONTH_NAMES[from.monthValue - 1]
    val last = "${MONTH_NAMES[to.monthValue - 1]} ${to.year}"
    if (from.year != to.year) return "$first ${from.year}–$last"

    return if (from.monthValue == to.monthValue) last else "$first–$last"
}

/** A `YYYY-MM-DD` string as a day, or null when its month has no such day. */
private fun toDay(value: String): LocalDate? = runCatching { LocalDate.parse(value) }.getOrNull()

private fun formatDay(day: LocalDate): String = "${MONTH_NAMES[day.monthValue - 1]} ${day.dayOfMonth}, ${day.year}"

/** A single day or a day range spelled out; anything unrecognised comes back as written. */
private fun formatDays(raw: String): String {
    val (first, last) = DAY_OR_DAY_RANGE.matchEntire(raw)?.destructured ?: return raw
    val from = toDay(first) ?: return raw
    val to = toDay(last.ifEmpty { first }) ?: return raw

    return if (from == to) formatDay(from) else "${formatDay(from)} – ${formatDay(to)}"
}
