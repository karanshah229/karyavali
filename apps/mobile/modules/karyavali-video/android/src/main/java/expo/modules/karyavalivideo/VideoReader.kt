package expo.modules.karyavalivideo

import android.content.Context
import android.media.MediaExtractor
import android.media.MediaFormat
import android.media.MediaMetadataRetriever
import android.net.Uri
import android.os.Build

/** Reads what a video is, without decoding it. */
internal fun readVideo(context: Context, uri: Uri): VideoInfo {
  val retriever = MediaMetadataRetriever()
  try {
    retriever.setDataSource(context, uri)
    fun number(key: Int) = retriever.extractMetadata(key)?.toLongOrNull() ?: 0L
    val width = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH).toInt()
    val height = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT).toInt()
    val sideways = number(MediaMetadataRetriever.METADATA_KEY_VIDEO_ROTATION) % 180L != 0L
    val track = videoTrack(context, uri)
    return VideoInfo(
      durationMs = number(MediaMetadataRetriever.METADATA_KEY_DURATION),
      width = if (sideways) height else width,
      height = if (sideways) width else height,
      bytes = sizeOf(context, uri),
      hasAudio = retriever.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO) == "yes",
      isH264 = track?.getString(MediaFormat.KEY_MIME) == MediaFormat.MIMETYPE_VIDEO_AVC,
      isHdr = track != null && isHdr(track),
      frameRate = frameRateOf(track),
    )
  } finally {
    retriever.release()
  }
}

private fun sizeOf(context: Context, uri: Uri): Long =
  context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { it.length.coerceAtLeast(0) } ?: 0

private fun videoTrack(context: Context, uri: Uri): MediaFormat? {
  val extractor = MediaExtractor()
  try {
    extractor.setDataSource(context, uri, null)
    return (0 until extractor.trackCount)
      .map { extractor.getTrackFormat(it) }
      .firstOrNull { it.getString(MediaFormat.KEY_MIME)?.startsWith("video/") == true }
  } finally {
    extractor.release()
  }
}

private fun isHdr(track: MediaFormat): Boolean {
  if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N) return false
  if (!track.containsKey(MediaFormat.KEY_COLOR_TRANSFER)) return false
  val transfer = track.getInteger(MediaFormat.KEY_COLOR_TRANSFER)
  return transfer == MediaFormat.COLOR_TRANSFER_HLG || transfer == MediaFormat.COLOR_TRANSFER_ST2084
}

private fun frameRateOf(track: MediaFormat?): Float {
  if (track == null || !track.containsKey(MediaFormat.KEY_FRAME_RATE)) return 0f
  // Some files hold it as an integer, some as a float.
  return try {
    track.getInteger(MediaFormat.KEY_FRAME_RATE).toFloat()
  } catch (_: ClassCastException) {
    track.getFloat(MediaFormat.KEY_FRAME_RATE)
  }
}
