import ExpoModulesCore
import UserNotifications

/// iOS side of the app's notification helpers: the app icon badge (ux-spec 12.2). Channels and
/// the Android settings screen do not exist on iOS.
public class KaryavaliNotifyModule: Module {
  public func definition() -> ModuleDefinition {
    Name("KaryavaliNotify")

    Function("createChannels") { (_: [[String: Any]]) in }

    Function("openNotificationSettings") {}

    Function("setBadgeCount") { (count: Int) in
      UNUserNotificationCenter.current().setBadgeCount(max(0, count)) { _ in }
    }

    // Android only (O3 suggested country, D1); iOS has no permission-free SIM country.
    Function("simCountryIso") { () -> String? in
      return nil
    }
  }
}
