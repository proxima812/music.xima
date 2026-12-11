package com.xima.music.player

import android.net.Uri
import androidx.media3.common.MediaItem
import androidx.media3.common.MediaMetadata
import androidx.media3.common.Player

/**
 * `QueueItem` (JSON из Rust) ↔ `MediaItem` Media3.
 *
 * `mediaId` — это `trackId` строкой: по нему события плеера возвращаются в строки БД.
 * URI дублируется в `RequestMetadata`, потому что `MediaItem.localConfiguration`
 * не переживает сериализацию между `MediaController` и `MediaSession`.
 */
internal object QueueMapper {

    fun toMediaItem(item: QueueItem): MediaItem {
        val uri = Uri.parse(item.uri)
        val metadata = MediaMetadata.Builder()
            .setTitle(item.title)
            .setArtist(item.artist)
            .setAlbumTitle(item.album)
            .setArtworkUri(item.artworkUri?.let(Uri::parse))
            .setDurationMs(item.durationMs.takeIf { it > 0L })
            .setTrackNumber(item.trackNumber)
            .setDiscNumber(item.discNumber)
            .setIsBrowsable(false)
            .setIsPlayable(true)
            .build()

        return MediaItem.Builder()
            .setMediaId(item.trackId.toString())
            .setUri(uri)
            .setRequestMetadata(MediaItem.RequestMetadata.Builder().setMediaUri(uri).build())
            .setMediaMetadata(metadata)
            .build()
    }

    fun trackIdOf(item: MediaItem?): Long? = item?.mediaId?.toLongOrNull()

    /**
     * Стык внутри альбома: тот же альбом и следующий номер трека (на том же
     * диске либо первый трек следующего). Такие треки на диске часто сведены
     * встык, и кроссфейд там не сглаживает, а рвёт живой переход — их отдаём
     * плееру как есть, gapless'ом.
     */
    fun isAlbumSeam(current: MediaItem?, next: MediaItem?): Boolean {
        val left = current?.mediaMetadata ?: return false
        val right = next?.mediaMetadata ?: return false
        return isAlbumSeam(
            leftAlbum = left.albumTitle?.toString(),
            leftTrack = left.trackNumber,
            leftDisc = left.discNumber,
            rightAlbum = right.albumTitle?.toString(),
            rightTrack = right.trackNumber,
            rightDisc = right.discNumber,
        )
    }

    /** Само правило, без Media3 — чтобы его можно было проверить тестом. */
    fun isAlbumSeam(
        leftAlbum: String?,
        leftTrack: Int?,
        leftDisc: Int?,
        rightAlbum: String?,
        rightTrack: Int?,
        rightDisc: Int?,
    ): Boolean {
        val album = leftAlbum?.trim()?.lowercase()
        if (album.isNullOrEmpty()) return false
        if (album != rightAlbum?.trim()?.lowercase()) return false

        val from = leftTrack ?: return false
        val to = rightTrack ?: return false
        val fromDisc = leftDisc ?: 1
        val toDisc = rightDisc ?: 1

        return when {
            fromDisc == toDisc -> to == from + 1
            toDisc == fromDisc + 1 -> to == 1
            else -> false
        }
    }

    fun trackIds(player: Player): List<Long> {
        if (!player.isCommandAvailable(Player.COMMAND_GET_TIMELINE)) return emptyList()
        val count = player.mediaItemCount
        if (count == 0) return emptyList()

        val ids = ArrayList<Long>(count)
        for (index in 0 until count) {
            val id = trackIdOf(player.getMediaItemAt(index))
            if (id != null) {
                ids.add(id)
            }
        }
        return ids
    }
}
