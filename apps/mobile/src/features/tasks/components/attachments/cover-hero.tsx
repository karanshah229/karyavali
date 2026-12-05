import * as React from 'react';
import { Pressable, useWindowDimensions } from 'react-native';

import { attachmentThumbPath, attachmentStoragePath } from '@karyavali/shared';

import { TestIds } from '@/constants/test-ids';

import { AttachmentThumb } from './attachment-thumb';
import { AS } from '../../attachment-strings';

/** Hero height: 180 pt, 120 pt at accessibility text sizes (12.4.5). */
export function coverHeight(fontScale: number): number {
  return fontScale >= 1.3 ? 120 : 180;
}

/**
 * T3 cover (12.4.5): full-width image above the breadcrumb that scrolls away with the content.
 * Uses the full image (the 512 px thumbnail would look soft at full width), falling back to the
 * local copy while the upload waits. Tap → T14.
 */
export function CoverHero({
  projectId,
  taskId,
  attachmentId,
  localUri,
  onPress,
}: {
  projectId: string;
  taskId: string;
  attachmentId: string;
  localUri?: string | null;
  onPress(): void;
}) {
  const { fontScale } = useWindowDimensions();
  const [useThumb, setUseThumb] = React.useState(false);
  const path = useThumb
    ? attachmentThumbPath(projectId, taskId, attachmentId)
    : attachmentStoragePath(projectId, taskId, attachmentId);
  return (
    <Pressable
      testID={TestIds.attachments.cover}
      onPress={onPress}
      className="-mx-4 mb-2"
      accessibilityRole="imagebutton"
      accessibilityLabel={AS.coverLabel}
    >
      <AttachmentThumb
        path={path}
        localUri={localUri}
        radius={0}
        style={{ width: '100%', height: coverHeight(fontScale) }}
        onMissing={(missing) => {
          if (missing && !useThumb) setUseThumb(true);
        }}
      />
    </Pressable>
  );
}
