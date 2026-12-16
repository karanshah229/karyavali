import { Stack } from 'expo-router';
import * as React from 'react';
import { Platform } from 'react-native';

import { TabStack, tabRootOptions } from '@/components/navigation/tab-stack';
import { S } from '@/i18n';

/** Web: a page opened by its address still gets a Back arrow, to the list of projects. */
export const unstable_settings = Platform.OS === 'web' ? { anchor: 'projects' } : {};

/**
 * Projects tab stack (ux-spec §5, §6): J1 Projects → J3 Project screen (tab bar visible) →
 * settings, statuses, tags, archived and deleted tasks; J11 Archived projects; J2 New project as
 * a sheet (iOS form sheet, Android full-screen dialog).
 */
export default function ProjectsLayout() {
  return (
    <TabStack>
      <Stack.Screen name="projects" options={tabRootOptions(S.shell.tabs.projects)} />
      <Stack.Screen name="project/[projectId]/index" options={{ headerLargeTitleEnabled: false }} />
      <Stack.Screen
        name="project/[projectId]/settings"
        options={{ headerLargeTitleEnabled: false }}
      />
      <Stack.Screen
        name="project/[projectId]/statuses"
        options={{ headerLargeTitleEnabled: false }}
      />
      <Stack.Screen name="project/[projectId]/tags" options={{ headerLargeTitleEnabled: false }} />
      <Stack.Screen
        name="project/[projectId]/archived"
        options={{ headerLargeTitleEnabled: false }}
      />
      <Stack.Screen
        name="project/[projectId]/deleted"
        options={{ headerLargeTitleEnabled: false }}
      />
      {/* M2a: J12 Members, J13 Member history, Transfer ownership. */}
      <Stack.Screen
        name="project/[projectId]/members/index"
        options={{ headerLargeTitleEnabled: false }}
      />
      <Stack.Screen
        name="project/[projectId]/members/history"
        options={{ headerLargeTitleEnabled: false }}
      />
      <Stack.Screen
        name="project/[projectId]/members/transfer"
        options={{ headerLargeTitleEnabled: false }}
      />
      {/* M4: J18 Fields, J20 Rules, J21 Edit rule (push). */}
      <Stack.Screen
        name="project/[projectId]/fields"
        options={{ headerLargeTitleEnabled: false }}
      />
      <Stack.Screen
        name="project/[projectId]/rules/index"
        options={{ headerLargeTitleEnabled: false }}
      />
      <Stack.Screen
        name="project/[projectId]/rules/[ruleId]"
        options={{ headerLargeTitleEnabled: false }}
      />
      <Stack.Screen name="archived-projects" options={{ headerLargeTitleEnabled: false }} />
      <Stack.Screen
        name="new-project"
        options={{
          presentation: Platform.OS === 'ios' ? 'formSheet' : 'fullScreenModal',
          headerLargeTitleEnabled: false,
          sheetGrabberVisible: true,
          sheetAllowedDetents: [1],
        }}
      />
    </TabStack>
  );
}
