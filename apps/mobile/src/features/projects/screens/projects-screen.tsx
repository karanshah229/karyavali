import { Folder } from 'lucide-react-native';
import * as React from 'react';
import { View } from 'react-native';

import { EmptyState } from '@/components/empty-state';

/** J1 Projects, M0 empty state (ux-spec S1). M1 adds the project list and "New project". */
export function ProjectsScreen() {
  return (
    <View className="flex-1 bg-background">
      <EmptyState icon={Folder} title="No projects yet" body="Projects will show up here." />
    </View>
  );
}
