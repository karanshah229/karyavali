package expo.modules.karyavalivideo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class VideoPlanTest {
  /** A minute from a phone's camera: 1080p, upright, about 17 Mbit/s. */
  private val phone =
    VideoInfo(
      durationMs = 60_000,
      width = 1080,
      height = 1920,
      bytes = 127_500_000,
      hasAudio = true,
      isH264 = true,
      isHdr = false,
      frameRate = 30f,
    )

  /** Made by this app before: 720p, 1.5 Mbit/s. */
  private val small = phone.copy(width = 720, height = 1280, bytes = 11_730_000)

  @Test
  fun makesAPhoneVideoSmaller() {
    val plan = VideoPlanner.plan(phone, VideoWish())
    assertTrue(plan.encode)
    assertEquals(720, plan.shortSide)
    assertEquals(1_500_000, plan.videoBitrate)
    assertEquals(0L, plan.startMs)
    assertEquals(60_000L, plan.endMs)
    // 1.564 Mbit/s for 60 seconds.
    assertEquals(11_730_000L, plan.bytes)
  }

  @Test
  fun copiesWhatIsSmallAlready() {
    val plan = VideoPlanner.plan(small, VideoWish())
    assertFalse(plan.encode)
    assertNull(plan.shortSide)
    assertEquals(small.bytes, plan.bytes)
  }

  @Test
  fun neverUsesMoreThanTheOriginal() {
    val plan = VideoPlanner.plan(phone.copy(bytes = 4_500_000), VideoWish())
    assertTrue(plan.encode)
    assertEquals(536_000, plan.videoBitrate)
    assertTrue(plan.bytes <= 4_500_000)
  }

  @Test
  fun trimmingAlwaysWritesNewPictures() {
    for (wish in listOf(VideoWish(startMs = 5000), VideoWish(endMs = 20_000))) {
      assertTrue(VideoPlanner.plan(small, wish).encode)
    }
    val plan = VideoPlanner.plan(small, VideoWish(startMs = 5000, endMs = 20_000))
    assertEquals(5000L, plan.startMs)
    assertEquals(20_000L, plan.endMs)
    assertTrue(plan.bytes < small.bytes / 3)
  }

  @Test
  fun muteTakesTheSoundOutWithoutTouchingThePictures() {
    val plan = VideoPlanner.plan(small, VideoWish(mute = true))
    assertTrue(plan.removeAudio)
    assertFalse(plan.encode)
    assertTrue(VideoPlanner.plan(small.copy(hasAudio = false), VideoWish()).removeAudio)
  }

  @Test
  fun writesWhatBrowsersCannotPlayAsH264() {
    assertTrue(VideoPlanner.plan(small.copy(isH264 = false), VideoWish()).encode)
    assertTrue(VideoPlanner.plan(small.copy(isHdr = true), VideoWish()).encode)
  }

  @Test
  fun dropsFramesOnlyAboveThirtyASecond() {
    assertEquals(30, VideoPlanner.plan(phone.copy(frameRate = 60f), VideoWish()).frameRate)
    assertNull(VideoPlanner.plan(phone.copy(frameRate = 30.02f), VideoWish()).frameRate)
    assertNull(VideoPlanner.plan(phone.copy(frameRate = 0f), VideoWish()).frameRate)
  }

  @Test
  fun staysInsideTheVideo() {
    val plan = VideoPlanner.plan(phone, VideoWish(startMs = -5, endMs = 999_999))
    assertEquals(0L, plan.startMs)
    assertEquals(60_000L, plan.endMs)
  }

  @Test
  fun refusesNothing() {
    assertThrows(IllegalArgumentException::class.java) {
      VideoPlanner.plan(phone, VideoWish(startMs = 30_000, endMs = 30_100))
    }
    assertThrows(IllegalArgumentException::class.java) {
      VideoPlanner.plan(phone.copy(durationMs = 0), VideoWish())
    }
  }
}
