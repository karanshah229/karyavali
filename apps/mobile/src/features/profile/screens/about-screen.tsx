import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { Stack } from 'expo-router';
import * as Updates from 'expo-updates';
import * as WebBrowser from 'expo-web-browser';
import { Code, FileText, Shield } from 'lucide-react-native';
import * as React from 'react';
import { Platform, ScrollView } from 'react-native';

import { ListRow, ListSection } from '@/components/list-row';
import { Text } from '@/components/ui/text';
import { LINKS } from '@/constants/links';
import { TestIds } from '@/constants/test-ids';
import { dateFormatter, fmt, formatTime, S } from '@/i18n';

/** "Version 0.1.0 (12)" from the native build, falling back to app.config. */
export function versionLabel(): string {
  const version = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '0.0.0';
  const build = Application.nativeBuildVersion ?? '1';
  return fmt(S.about.version, { version, build });
}

type RunningUpdate = Pick<typeof Updates, 'isEnabled' | 'isEmbeddedLaunch' | 'createdAt'>;

/**
 * KD-43 follow-up: "Update from 24 Dec 2026, 14:05" when the app runs an over-the-air update it
 * downloaded, so the owner can tell which one. Null when it runs the bundle the build came with,
 * in development (updates are off, `createdAt` is null) and on the web, which has no such updates
 * (expo-updates' web module reports neither an embedded launch nor a date).
 */
export function updateLabel(
  updates: RunningUpdate = Updates,
  os: string = Platform.OS,
): string | null {
  if (os === 'web' || !updates.isEnabled || updates.isEmbeddedLaunch) return null;
  const ms = updates.createdAt?.getTime();
  if (ms == null || !Number.isFinite(ms)) return null;
  const day = dateFormatter({ day: 'numeric', month: 'short', year: 'numeric' }).format(ms);
  return fmt(S.about.update, { date: `${day}, ${formatTime(ms)}` });
}

/**
 * P6 About (ux-spec §10), M0 subset: version and build (and the running update, if any), source
 * code, Privacy Policy, Terms. Open-source licences and Send diagnostics come later.
 */
export function AboutScreen() {
  const open = (url: string) => void WebBrowser.openBrowserAsync(url);
  const update = updateLabel();
  return (
    <ScrollView
      testID={TestIds.about.screen}
      className="flex-1 bg-background"
      contentContainerClassName="gap-groups p-gutter"
    >
      <Stack.Screen options={{ title: S.about.title }} />
      <ListSection>
        <ListRow testID={TestIds.about.version} title={versionLabel()} />
        {update ? (
          // Selectable, so it can be copied into a ticket.
          <ListRow
            testID={TestIds.about.update}
            title={update}
            richTitle={<Text selectable>{update}</Text>}
          />
        ) : null}
      </ListSection>
      <ListSection>
        <ListRow
          testID={TestIds.about.sourceCode}
          icon={Code}
          title={S.about.sourceCode}
          navigates
          onPress={() => open(LINKS.sourceCode)}
        />
        <ListRow
          testID={TestIds.about.privacy}
          icon={Shield}
          title={S.about.privacy}
          navigates
          onPress={() => open(LINKS.privacy)}
        />
        <ListRow
          testID={TestIds.about.terms}
          icon={FileText}
          title={S.about.terms}
          navigates
          onPress={() => open(LINKS.terms)}
        />
      </ListSection>
      <Text variant="footnote" className="text-center text-muted-foreground">
        {S.about.footer}
      </Text>
    </ScrollView>
  );
}
