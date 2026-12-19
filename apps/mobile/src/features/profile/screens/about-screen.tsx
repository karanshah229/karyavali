import * as Application from 'expo-application';
import Constants from 'expo-constants';
import { Stack } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Code, FileText, Shield } from 'lucide-react-native';
import * as React from 'react';
import { ScrollView } from 'react-native';

import { ListRow, ListSection } from '@/components/list-row';
import { Text } from '@/components/ui/text';
import { LINKS } from '@/constants/links';
import { TestIds } from '@/constants/test-ids';
import { fmt, S } from '@/i18n';

/** "Version 0.1.0 (12)" from the native build, falling back to app.config. */
export function versionLabel(): string {
  const version = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '0.0.0';
  const build = Application.nativeBuildVersion ?? '1';
  return fmt(S.about.version, { version, build });
}

/**
 * P6 About (ux-spec §10), M0 subset: version and build, source code, Privacy Policy, Terms.
 * Open-source licences and Send diagnostics come later.
 */
export function AboutScreen() {
  const open = (url: string) => void WebBrowser.openBrowserAsync(url);
  return (
    <ScrollView
      testID={TestIds.about.screen}
      className="flex-1 bg-background"
      contentContainerClassName="gap-groups p-gutter"
    >
      <Stack.Screen options={{ title: S.about.title }} />
      <ListSection>
        <ListRow testID={TestIds.about.version} title={versionLabel()} />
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
