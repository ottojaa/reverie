package com.reverie.app.ui.screens.viewer.viewers

import androidx.compose.ui.unit.IntRect
import me.saket.telephoto.subsamplingimage.SubSamplingImageSource
import me.saket.telephoto.subsamplingimage.internal.ImageRegionDecoder

/**
 * This image, with none of its decoded tiles reported as HDR.
 *
 * `SubSamplingImage` switches the whole window to HDR colour mode while it shows a tile that has a
 * gain map, as Ultra HDR photos from phone cameras do. The mode changes how the rest of the screen
 * looks too, so the viewer's background changed colour right after a photo opened. The library has
 * no option for this; the tile's flag is what it reads. In the default colour mode the gain map is
 * left unused and the photo's SDR picture is drawn.
 */
internal fun SubSamplingImageSource.toSdr(): SubSamplingImageSource = SdrImageSource(this)

private class SdrImageSource(
    private val source: SubSamplingImageSource,
) : SubSamplingImageSource by source {
    override suspend fun decoder(): ImageRegionDecoder.Factory {
        val factory = source.decoder()
        return ImageRegionDecoder.Factory { params -> SdrRegionDecoder(factory.create(params)) }
    }
}

private class SdrRegionDecoder(
    private val decoder: ImageRegionDecoder,
) : ImageRegionDecoder by decoder {
    override suspend fun decodeRegion(region: IntRect, sampleSize: Int) = ImageRegionDecoder.DecodeResult(
        painter = decoder.decodeRegion(region, sampleSize).painter,
        hasUltraHdrContent = false,
    )
}
