import { CloudOff } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { Text } from '@/components/ui/text';
import { useIsOnline } from '@/hooks/use-network';
import { S } from '@/i18n';

/** "Saturday, 29 November" in the device locale. */
export function formatToday(date: Date): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }).format(date);
  } catch {
    return date.toDateString();
  }
}

/**
 * Subtitle line under a tab-root title (ux-spec §9.7): offline line when offline, otherwise the
 * optional `text` (today's date on My Tasks). Renders nothing when both are absent.
 */
export function TabSubtitle({ text }: { text?: string }) {
  const online = useIsOnline();
  if (!online) {
    return (
      <View
        className="flex-row items-center gap-2 px-4 pb-2 pt-1"
        accessible
        accessibilityLabel={S.shell.offlineLabel}
      >
        <Icon as={CloudOff} size={16} className="text-muted-foreground" />
        <Text variant="subhead" className="flex-1 text-muted-foreground">
          {S.shell.offline}
        </Text>
      </View>
    );
  }
  if (!text) return null;
  return (
    <Text variant="subhead" className="px-4 pb-2 pt-1 text-muted-foreground">
      {text}
    </Text>
  );
}
