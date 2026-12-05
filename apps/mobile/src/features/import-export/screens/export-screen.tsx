import { Stack, useLocalSearchParams } from 'expo-router';
import * as React from 'react';
import { View } from 'react-native';

import { ExportContent } from '../components/export-content';
import { IES } from '../strings';

/** P12 Export pushed inside P1's stack from P11 (ux-spec 12B.12). */
export function ExportScreen() {
  const { scope, projectId } = useLocalSearchParams<{ scope?: string; projectId?: string }>();
  return (
    <View className="flex-1 bg-background">
      <Stack.Screen options={{ title: IES.p12.title }} />
      <ExportContent scope={scope === 'all' ? 'all' : 'project'} projectId={projectId ?? null} />
    </View>
  );
}
