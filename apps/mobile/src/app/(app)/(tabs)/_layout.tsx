import { NativeTabs } from 'expo-router/native-tabs';
import * as React from 'react';
import { Platform, useWindowDimensions } from 'react-native';

import { inboxBadgeLabel } from '@karyavali/shared';

import { useTabIcons } from '@/components/navigation/tab-icons';
import { tabLabelFontSize } from '@/components/navigation/tab-label';
import { resetTabToRoot } from '@/components/navigation/tab-root';
import { TestIds } from '@/constants/test-ids';
import { useUnreadCount } from '@/features/inbox';
import { requestSearchFocus } from '@/features/search';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { fmt, S } from '@/i18n';
import { setAppBadge } from '@/lib/notify-native';

/**
 * App shell tabs (ux-spec §5, S1): native tab bar, icons with always-visible labels.
 * Tab icons are platform symbols (SF Symbols / Material Symbols, design-tokens.md §9).
 *
 * Five tabs (D3): My Tasks · Projects · Search (centre) · Inbox · Settings. Inbox carries the unread
 * badge ("99+" above 99, none at 0; 12.2); the iOS app icon badge follows the same count. Search has
 * no search role: on iOS 26 that role moves it to a separate trailing button.
 *
 * D4: the native Material 3 bar stays; its icon pill (active indicator) uses the primary tint and
 * the press ripple uses the primary colour, not the wallpaper (dynamic) colour Android picks by
 * default, which showed as a yellow highlight (F-3b).
 *
 * Tapping the open tab again pops its stack to the first screen (native). A stack that does not
 * start there (a second shell pushed from task detail's project link) is reset to it (KD-31).
 */
/** My Tasks is the home tab (ux-spec S1, A1). */
export const unstable_settings = { initialRouteName: '(my-tasks)' };

export default function TabsLayout() {
  const { colors } = useColorScheme();
  const icon = useTabIcons();
  const unread = useUnreadCount();
  const badge = inboxBadgeLabel(unread);
  React.useEffect(() => setAppBadge(unread), [unread]);
  const ripple = withAlpha(colors.primary, 0.2);
  // Android labels scale with the font size only up to 130 %, so five labels fit at 200 %.
  const { fontScale } = useWindowDimensions();
  const fontSize = Platform.OS === 'android' ? tabLabelFontSize(fontScale) : undefined;
  return (
    <NativeTabs
      tintColor={colors.primary}
      iconColor={{ default: colors.mutedForeground, selected: colors.primary }}
      labelStyle={{
        default: { color: colors.mutedForeground, fontSize },
        selected: { color: colors.primary, fontSize },
      }}
      backgroundColor={colors.card}
      indicatorColor={colors.primaryTint}
      rippleColor={ripple}
      // Material shows only the selected label once there are 4+ tabs ("auto"); ux-spec §5 wants
      // every label visible (lost when Inbox became the 4th tab).
      labelVisibilityMode="labeled"
    >
      <NativeTabs.Trigger
        name="(my-tasks)"
        indicatorColor={colors.primaryTint}
        listeners={backToRoot}
      >
        <NativeTabs.Trigger.Icon sf="checklist" {...icon('checklist')} />
        <NativeTabs.Trigger.Label>{S.shell.tabs.myTasks}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="(projects)"
        indicatorColor={colors.primaryTint}
        listeners={backToRoot}
      >
        <NativeTabs.Trigger.Icon
          sf={{ default: 'folder', selected: 'folder.fill' }}
          {...icon('folder')}
        />
        <NativeTabs.Trigger.Label>{S.shell.tabs.projects}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="(search)"
        testID={TestIds.tabs.search}
        indicatorColor={colors.primaryTint}
        // F-6: tapping Search while it is open focuses the search box. tabPress fires before the
        // tab switches, so isFocused() is true only for a repeat tap.
        listeners={({ navigation, route }) => ({
          tabPress: () => {
            if (!navigation.isFocused()) return;
            resetTabToRoot(navigation, route.name);
            requestSearchFocus();
          },
        })}
      >
        <NativeTabs.Trigger.Icon sf="magnifyingglass" {...icon('search')} />
        <NativeTabs.Trigger.Label>{S.shell.tabs.search}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="(inbox)"
        indicatorColor={colors.primaryTint}
        listeners={backToRoot}
        // iOS adds the badge value to the label natively; Android needs it spelled out (12.2).
        accessibilityLabel={
          Platform.OS === 'android' && badge
            ? fmt(S.shell.inboxUnreadLabel, { n: unread })
            : undefined
        }
      >
        <NativeTabs.Trigger.Icon
          sf={{ default: 'tray', selected: 'tray.fill' }}
          {...icon('inbox')}
        />
        <NativeTabs.Trigger.Label>{S.shell.tabs.inbox}</NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Badge hidden={!badge}>{badge ?? undefined}</NativeTabs.Trigger.Badge>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="(settings)"
        testID={TestIds.tabs.settings}
        indicatorColor={colors.primaryTint}
        listeners={backToRoot}
      >
        <NativeTabs.Trigger.Icon
          sf={{ default: 'gearshape', selected: 'gearshape.fill' }}
          {...icon('settings')}
        />
        <NativeTabs.Trigger.Label>{S.shell.tabs.settings}</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

type TriggerListeners = NonNullable<React.ComponentProps<typeof NativeTabs.Trigger>['listeners']>;

/** KD-31: a repeat tap (tabPress fires before a switch, so focused means repeat) reaches the root. */
const backToRoot: TriggerListeners = ({ navigation, route }) => ({
  tabPress: () => {
    if (navigation.isFocused()) resetTabToRoot(navigation, route.name);
  },
});

/** `#RRGGBB` plus alpha as `rgba()`; the ripple needs transparency to read as a press, not a fill. */
function withAlpha(hex: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
  const n = Number.parseInt(hex.slice(1, 7), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}
