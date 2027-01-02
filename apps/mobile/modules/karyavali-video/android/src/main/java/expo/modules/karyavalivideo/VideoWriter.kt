package expo.modules.karyavalivideo

import android.content.Context
import android.net.Uri
import androidx.annotation.OptIn
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.audio.AudioProcessor
import androidx.media3.common.audio.ChannelMixingAudioProcessor
import androidx.media3.common.audio.ChannelMixingMatrix
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.FrameDropEffect
import androidx.media3.effect.Presentation
import androidx.media3.transformer.AudioEncoderSettings
import androidx.media3.transformer.Composition
import androidx.media3.transformer.DefaultEncoderFactory
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.EditedMediaItemSequence
import androidx.media3.transformer.Effects
import androidx.media3.transformer.InAppMp4Muxer
import androidx.media3.transformer.Transformer
import androidx.media3.transformer.VideoEncoderSettings

/**
 * Turns a plan into Media3's words. Media3's trimming by "edit list" stays off (its default): it
 * only marks the cut parts, and they would still be inside the file.
 */
@OptIn(UnstableApi::class)
internal object VideoWriter {
  fun transformer(context: Context, plan: VideoPlan): Transformer {
    val builder =
      Transformer.Builder(context)
        // Media3 copies the original's metadata, also where it was taken. Nothing of it goes along.
        .setMuxerFactory(InAppMp4Muxer.Factory { entries -> entries.clear() })
    if (!plan.encode) return builder.build()
    // Settings of our own also make Media3 write new pictures, even where it could copy them.
    val encoders =
      DefaultEncoderFactory.Builder(context)
        .setRequestedVideoEncoderSettings(
          VideoEncoderSettings.Builder().setBitrate(plan.videoBitrate).build()
        )
        .setRequestedAudioEncoderSettings(
          AudioEncoderSettings.Builder().setBitrate(plan.audioBitrate).build()
        )
        .build()
    return builder
      .setVideoMimeType(MimeTypes.VIDEO_H264)
      .setAudioMimeType(MimeTypes.AUDIO_AAC)
      .setEncoderFactory(encoders)
      .build()
  }

  fun composition(uri: Uri, plan: VideoPlan, durationMs: Long): Composition {
    val item = MediaItem.Builder().setUri(uri)
    if (plan.startMs > 0 || plan.endMs < durationMs) {
      item.setClippingConfiguration(
        MediaItem.ClippingConfiguration.Builder()
          .setStartPositionMs(plan.startMs)
          .setEndPositionMs(plan.endMs)
          .build()
      )
    }
    val edited =
      EditedMediaItem.Builder(item.build())
        .setRemoveAudio(plan.removeAudio)
        .setEffects(if (plan.encode) effects(plan) else Effects.EMPTY)
        .build()
    return Composition.Builder(EditedMediaItemSequence.Builder(edited).build())
      // HDR looks grey on screens without it, and browsers don't play it everywhere.
      .setHdrMode(
        if (plan.encode) Composition.HDR_MODE_TONE_MAP_HDR_TO_SDR_USING_OPEN_GL
        else Composition.HDR_MODE_KEEP_HDR
      )
      .build()
  }

  private fun effects(plan: VideoPlan): Effects {
    val sound = mutableListOf<AudioProcessor>()
    if (!plan.removeAudio) {
      sound +=
        ChannelMixingAudioProcessor().apply {
          for (channels in 1..6) {
            putChannelMixingMatrix(ChannelMixingMatrix.createForConstantPower(channels, 1))
          }
        }
    }
    val pictures = mutableListOf<Effect>()
    plan.frameRate?.let {
      pictures += FrameDropEffect.createDefaultFrameDropEffect(it.toFloat())
    }
    plan.shortSide?.let { pictures += Presentation.createForShortSide(it) }
    return Effects(sound, pictures)
  }
}
