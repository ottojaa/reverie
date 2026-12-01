package com.reverie.app.editor.crop

/** The shapes the Crop tab offers. A preset is a width over height in pixels; Free has none. */
enum class AspectPreset(val label: String, private val ratio: Double?) {
    FREE("Free", null),
    ORIGINAL("Original", null),
    SQUARE("1:1", 1.0),
    PORTRAIT_4_5("4:5", 4.0 / 5.0),
    LANDSCAPE_4_3("4:3", 4.0 / 3.0),
    LANDSCAPE_3_2("3:2", 3.0 / 2.0),
    WIDE_16_9("16:9", 16.0 / 9.0),
    TALL_9_16("9:16", 9.0 / 16.0),
    ;

    /** The width over height a crop must keep, or null when it may take any shape. [original] is the photo's own. */
    fun lockFor(original: Double): Double? = if (this == ORIGINAL) original else ratio
}
