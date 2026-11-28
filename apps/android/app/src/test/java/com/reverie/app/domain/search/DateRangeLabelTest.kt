package com.reverie.app.domain.search

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.Assert.assertEquals
import org.junit.Test

/** The date filter labels, on the cases the web runs too (libs/shared/src/helpers/formatting.test.ts). */
class DateRangeLabelTest {
    @Test fun `labels date values as the web does`() {
        val text = checkNotNull(javaClass.classLoader?.getResource("date-range-labels.json")) { "Missing fixture" }
            .readText()
        val cases = Json.parseToJsonElement(text).jsonObject.getValue("cases").jsonArray.map { it.jsonObject }

        val labels = cases.map { it.getValue("value").jsonPrimitive.content }.map { it to formatDateRange(it) }

        val expected = cases.map { case ->
            case.getValue("value").jsonPrimitive.content to case.getValue("label").jsonPrimitive.content
        }
        assertEquals(expected, labels)
    }
}
