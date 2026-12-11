package com.xima.music.player

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/** Правило бесшовного стыка (без Media3): см. `QueueMapper.isAlbumSeam`. */
class QueueMapperTest {

    private fun seam(
        leftAlbum: String?,
        leftTrack: Int?,
        rightAlbum: String?,
        rightTrack: Int?,
        leftDisc: Int? = null,
        rightDisc: Int? = null,
    ): Boolean = QueueMapper.isAlbumSeam(
        leftAlbum = leftAlbum,
        leftTrack = leftTrack,
        leftDisc = leftDisc,
        rightAlbum = rightAlbum,
        rightTrack = rightTrack,
        rightDisc = rightDisc,
    )

    @Test
    fun consecutiveTracksOfTheSameAlbumAreASeam() {
        assertTrue(seam("Dark Side of the Moon", 4, "Dark Side of the Moon", 5))
        assertTrue(seam("  Abbey Road ", 1, "abbey road", 2))
    }

    @Test
    fun firstTrackOfTheNextDiscContinuesTheAlbum() {
        assertTrue(seam("Mellon Collie", 6, "Mellon Collie", 1, leftDisc = 1, rightDisc = 2))
        assertFalse(seam("Mellon Collie", 6, "Mellon Collie", 3, leftDisc = 1, rightDisc = 2))
    }

    @Test
    fun differentAlbumsOrGapsAreNotASeam() {
        assertFalse(seam("The Bends", 4, "OK Computer", 5))
        assertFalse(seam("The Bends", 4, "The Bends", 9))
        assertFalse(seam("The Bends", 4, "The Bends", 4))
    }

    @Test
    fun missingAlbumOrNumbersFallBackToCrossfade() {
        assertFalse(seam(null, 1, null, 2))
        assertFalse(seam("", 1, "", 2))
        assertFalse(seam("The Bends", null, "The Bends", 2))
        assertFalse(seam("The Bends", 1, "The Bends", null))
    }
}
