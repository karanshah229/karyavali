import { useLocalSearchParams } from 'expo-router';
import * as React from 'react';

import { GroupScreen } from '@/features/groups';

/** P10 Group (M3, ux-spec 12A.17). */
export default function GroupRoute() {
  const { groupId = '' } = useLocalSearchParams<{ groupId: string }>();
  return <GroupScreen groupId={groupId} />;
}
