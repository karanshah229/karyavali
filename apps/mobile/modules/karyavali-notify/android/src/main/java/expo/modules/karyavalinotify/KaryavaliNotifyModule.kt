package expo.modules.karyavalinotify

import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.telephony.TelephonyManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.util.Locale

/** One Android notification channel (ux-spec 12.16: one per P7 switch). */
class ChannelSpec : Record {
  @Field var id: String = ""
  @Field var name: String = ""
  @Field var description: String? = null
  /** NotificationManager importance (3 = default, 4 = high). */
  @Field var importance: Int = NotificationManager.IMPORTANCE_DEFAULT
}

/**
 * Small native helpers the app needs around React Native Firebase messaging (which has no
 * channel or badge API): create notification channels, open the app's system notification
 * settings (P7 "More settings"), and the iOS app badge (no-op here: the launcher shows a dot).
 */
class KaryavaliNotifyModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("KaryavaliNotify")

    Function("createChannels") { channels: List<ChannelSpec> ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return@Function
      val context = appContext.reactContext ?: return@Function
      val manager =
        context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      for (spec in channels) {
        val channel = NotificationChannel(spec.id, spec.name, spec.importance)
        spec.description?.let { channel.description = it }
        manager.createNotificationChannel(channel)
      }
    }

    Function("openNotificationSettings") {
      // The no-argument Function overload expects Any?, so a bare return@Function (Unit) fails.
      val context = appContext.reactContext ?: return@Function null
      val intent =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
          Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS)
            .putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
        } else {
          Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS)
            .setData(android.net.Uri.parse("package:" + context.packageName))
        }
      intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      context.startActivity(intent)
    }

    Function("setBadgeCount") { _: Int -> }

    // O3 suggested country (D1): SIM country, else the mobile network's country. Neither call
    // needs a runtime permission (no READ_PHONE_STATE). Uppercase ISO 3166-1 alpha-2, or null.
    Function("simCountryIso") {
      val context = appContext.reactContext ?: return@Function null
      val tm =
        context.getSystemService(Context.TELEPHONY_SERVICE) as? TelephonyManager
          ?: return@Function null
      val iso =
        try {
          tm.simCountryIso?.takeIf { it.length == 2 }
            ?: tm.networkCountryIso?.takeIf { it.length == 2 }
        } catch (e: Exception) {
          null
        }
      iso?.uppercase(Locale.ROOT)
    }
  }
}
