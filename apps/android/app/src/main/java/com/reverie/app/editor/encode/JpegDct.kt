package com.reverie.app.editor.encode

/**
 * The AAN forward DCT (the Arai, Agui and Nakajima factoring that libjpeg's float DCT uses): 5 multiplies per eight
 * values. Its output is scaled per coefficient; [JpegStripEncoder] folds the undoing of that scale into the quantiser.
 */
internal fun forwardDct(data: FloatArray) {
    for (row in 0 until 8) dctPass(data, row * 8, 1)
    for (column in 0 until 8) dctPass(data, column, 8)
}

private fun dctPass(d: FloatArray, start: Int, step: Int) {
    val tmp0 = d[start] + d[start + 7 * step]
    val tmp7 = d[start] - d[start + 7 * step]
    val tmp1 = d[start + step] + d[start + 6 * step]
    val tmp6 = d[start + step] - d[start + 6 * step]
    val tmp2 = d[start + 2 * step] + d[start + 5 * step]
    val tmp5 = d[start + 2 * step] - d[start + 5 * step]
    val tmp3 = d[start + 3 * step] + d[start + 4 * step]
    val tmp4 = d[start + 3 * step] - d[start + 4 * step]

    val even0 = tmp0 + tmp3
    val even3 = tmp0 - tmp3
    val even1 = tmp1 + tmp2
    val even2 = tmp1 - tmp2
    d[start] = even0 + even1
    d[start + 4 * step] = even0 - even1
    val z1 = (even2 + even3) * 0.707106781f
    d[start + 2 * step] = even3 + z1
    d[start + 6 * step] = even3 - z1

    val odd0 = tmp4 + tmp5
    val odd1 = tmp5 + tmp6
    val odd2 = tmp6 + tmp7
    val z5 = (odd0 - odd2) * 0.382683433f
    val z2 = 0.541196100f * odd0 + z5
    val z4 = 1.306562965f * odd2 + z5
    val z3 = odd1 * 0.707106781f
    val z11 = tmp7 + z3
    val z13 = tmp7 - z3
    d[start + 5 * step] = z13 + z2
    d[start + 3 * step] = z13 - z2
    d[start + step] = z11 + z4
    d[start + 7 * step] = z11 - z4
}
