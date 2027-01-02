package expo.modules.karyavalivideo

import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import androidx.media3.transformer.Composition
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.ProgressHolder
import androidx.media3.transformer.Transformer
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** What `prepare` is asked for; the numbers are those of RFC KD-87 unless the app says otherwise. */
class PrepareOptions : Record {
  /** Chosen by the app: progress and `cancel` name it. */
  @Field var id: String = ""
  @Field var uri: String = ""
  @Field var startMs: Double = 0.0
  @Field var endMs: Double? = null
  @Field var mute: Boolean = false
  @Field var maxShortSide: Int = 720
  @Field var videoBitrate: Int = 1_500_000
  @Field var audioBitrate: Int = 64_000

  fun wish() =
    VideoWish(
      startMs = startMs.toLong(),
      endMs = endMs?.toLong(),
      mute = mute,
      maxShortSide = maxShortSide,
      videoBitrate = videoBitrate,
      audioBitrate = audioBitrate,
    )
}

private class VideoException(code: String, message: String, cause: Throwable? = null) :
  CodedException(code, message, cause)

private const val PROGRESS = "progress"
private const val PROGRESS_EVERY_MS = 200L

/**
 * Trims a video, takes its sound out and makes it smaller, on the phone (KD-87). Android only.
 * The new file is in the app's cache and holds no location. Cover pictures and playing are
 * expo-video's.
 */
@OptIn(UnstableApi::class)
class KaryavaliVideoModule : Module() {
  private class Job(val transformer: Transformer, val output: File, val promise: Promise)

  /** Only touched on the main thread, where Media3 wants its transformers. */
  private val jobs = mutableMapOf<String, Job>()
  /** Cancelled while the file was still being read. */
  private val reading = mutableSetOf<String>()
  private val handler = Handler(Looper.getMainLooper())

  private val context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("KaryavaliVideo")
    Events(PROGRESS)

    AsyncFunction("getInfo") Coroutine { uri: String ->
      withContext(Dispatchers.IO) { describe(read(Uri.parse(uri))) }
    }

    AsyncFunction("prepare") { options: PrepareOptions, promise: Promise ->
      appContext.mainQueue.launch {
        reading += options.id
        try {
          val uri = Uri.parse(options.uri)
          val info = withContext(Dispatchers.IO) { read(uri) }
          if (!reading.remove(options.id)) throw cancelled()
          start(options, uri, info, promise)
        } catch (e: IllegalArgumentException) {
          promise.reject(VideoException("ERR_VIDEO_EMPTY", e.message ?: "nothing is left", e))
        } catch (e: CodedException) {
          promise.reject(e)
        } catch (e: Exception) {
          promise.reject(VideoException("ERR_VIDEO_FAILED", "the video can't be changed", e))
        } finally {
          reading -= options.id
        }
      }
    }

    AsyncFunction("cancel") { id: String ->
      appContext.mainQueue.launch {
        reading -= id
        cancel(id)
      }
    }

    OnDestroy { handler.post { jobs.keys.toList().forEach(::cancel) } }
  }

  private fun read(uri: Uri): VideoInfo =
    try {
      readVideo(context, uri)
    } catch (e: Exception) {
      throw VideoException("ERR_VIDEO_UNREADABLE", "the video can't be read", e)
    }

  private fun start(options: PrepareOptions, uri: Uri, info: VideoInfo, promise: Promise) {
    val plan = VideoPlanner.plan(info, options.wish())
    val folder = File(context.cacheDir, "karyavali-video").apply { mkdirs() }
    val output = File.createTempFile("video-", ".mp4", folder)
    val transformer = VideoWriter.transformer(context, plan)
    val id = options.id
    transformer.addListener(
      object : Transformer.Listener {
        override fun onCompleted(composition: Composition, result: ExportResult) {
          val job = jobs.remove(id) ?: return
          val made =
            try {
              read(Uri.fromFile(output))
            } catch (e: CodedException) {
              output.delete()
              job.promise.reject(e)
              return
            }
          job.promise.resolve(describe(made) + ("uri" to Uri.fromFile(output).toString()))
        }

        override fun onError(
          composition: Composition,
          result: ExportResult,
          exception: ExportException,
        ) {
          val job = jobs.remove(id) ?: return
          output.delete()
          job.promise.reject(VideoException(codeOf(exception), exception.errorCodeName, exception))
        }
      }
    )
    jobs[id] = Job(transformer, output, promise)
    transformer.start(VideoWriter.composition(uri, plan, info.durationMs), output.path)
    report(id)
  }

  /** Media3 has to be asked how far it is. */
  private fun report(id: String) {
    val job = jobs[id] ?: return
    val holder = ProgressHolder()
    if (job.transformer.getProgress(holder) == Transformer.PROGRESS_STATE_AVAILABLE) {
      sendEvent(PROGRESS, mapOf("id" to id, "progress" to holder.progress / 100.0))
    }
    handler.postDelayed({ report(id) }, PROGRESS_EVERY_MS)
  }

  private fun cancel(id: String) {
    val job = jobs.remove(id) ?: return
    job.transformer.cancel()
    job.output.delete()
    job.promise.reject(cancelled())
  }

  private fun cancelled() = VideoException("ERR_VIDEO_CANCELLED", "cancelled")

  private fun describe(info: VideoInfo) =
    mapOf(
      "durationMs" to info.durationMs.toDouble(),
      "width" to info.width,
      "height" to info.height,
      "size" to info.bytes.toDouble(),
      "hasAudio" to info.hasAudio,
    )

  /** This phone can't read or write such a video, or something went wrong on the way. */
  private fun codeOf(e: ExportException) =
    when (e.errorCode) {
      ExportException.ERROR_CODE_DECODER_INIT_FAILED,
      ExportException.ERROR_CODE_DECODING_FORMAT_UNSUPPORTED,
      ExportException.ERROR_CODE_ENCODER_INIT_FAILED,
      ExportException.ERROR_CODE_ENCODING_FORMAT_UNSUPPORTED -> "ERR_VIDEO_UNSUPPORTED"
      else -> "ERR_VIDEO_FAILED"
    }
}
