package expo.modules.karyavalivideo

import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.roundToLong

/** What a video file is. Width and height are as it is shown, after turning it upright. */
data class VideoInfo(
  val durationMs: Long,
  val width: Int,
  val height: Int,
  val bytes: Long,
  val hasAudio: Boolean,
  val isH264: Boolean,
  val isHdr: Boolean,
  /** 0: unknown. */
  val frameRate: Float,
)

/** What a video may be at most (RFC KD-87, Compression), and what the person chose. */
data class VideoWish(
  val startMs: Long = 0,
  /** Null: to the end. */
  val endMs: Long? = null,
  val mute: Boolean = false,
  val maxShortSide: Int = 720,
  val videoBitrate: Int = 1_500_000,
  val audioBitrate: Int = 64_000,
  val maxFrameRate: Int = 30,
)

data class VideoPlan(
  val startMs: Long,
  val endMs: Long,
  val removeAudio: Boolean,
  /** False: the pictures and the sound are copied as they are, which takes a second. */
  val encode: Boolean,
  /** Null: the size stays. */
  val shortSide: Int?,
  val videoBitrate: Int,
  val audioBitrate: Int,
  /** Null: the frame rate stays. */
  val frameRate: Int?,
  /** About how big the new file gets. */
  val bytes: Long,
)

/** Plain arithmetic, without Android in it: tested by VideoPlanTest. */
object VideoPlanner {
  /** Shorter than this is no video. */
  const val SHORTEST_MS = 500L

  /** An original this close to the wanted bitrate is not worth a second loss of quality. */
  private const val CLOSE_ENOUGH = 1.15

  fun plan(info: VideoInfo, wish: VideoWish): VideoPlan {
    require(info.durationMs > 0 && info.width > 0 && info.height > 0) { "not a video" }
    val end = (wish.endMs ?: info.durationMs).coerceIn(0, info.durationMs)
    val start = wish.startMs.coerceIn(0, end)
    require(end - start >= min(SHORTEST_MS, info.durationMs)) { "nothing is left" }

    val removeAudio = wish.mute || !info.hasAudio
    val original = originalVideoBitrate(info, wish.audioBitrate)
    val shorter = min(info.width, info.height)
    val shortSide = wish.maxShortSide.takeIf { shorter > it }
    val frameRate = wish.maxFrameRate.takeIf { info.frameRate > it + 1 }
    val trimmed = start > 0 || end < info.durationMs

    // Trimming always writes new pictures: a copy would start at an earlier key frame and keep what
    // was cut inside the file, where a player can still find it.
    val encode =
      trimmed ||
        shortSide != null ||
        frameRate != null ||
        !info.isH264 ||
        info.isHdr ||
        original > wish.videoBitrate * CLOSE_ENOUGH
    // Never more than the original has.
    val videoBitrate = if (encode) min(wish.videoBitrate, original) else original
    val sound = if (removeAudio) 0 else wish.audioBitrate
    val bytes =
      if (encode) ((videoBitrate + sound).toDouble() * (end - start) / 8000).roundToLong()
      else info.bytes
    return VideoPlan(
      startMs = start,
      endMs = end,
      removeAudio = removeAudio,
      encode = encode,
      shortSide = shortSide,
      videoBitrate = videoBitrate,
      audioBitrate = wish.audioBitrate,
      frameRate = frameRate,
      bytes = bytes,
    )
  }

  /** Bits a second of the pictures: all of the file without its sound. */
  private fun originalVideoBitrate(info: VideoInfo, audioBitrate: Int): Int {
    val all = info.bytes * 8000.0 / info.durationMs
    val pictures = if (info.hasAudio) max(all - audioBitrate, all / 2) else all
    return max(100_000, min(pictures, Int.MAX_VALUE.toDouble()).roundToInt())
  }
}
