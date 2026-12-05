import { Image } from 'expo-image';
import { ImageIcon } from 'lucide-react-native';
import * as React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

import { Icon } from '@/components/ui/icon';
import { useStorageUrl } from '@/data/attachment-urls';
import { cn } from '@/lib/utils';

/**
 * An attachment image: the thumbnail from Storage, or the local copy while it waits in the
 * outbox. Before the file reaches Storage it shows a muted placeholder.
 */
export function AttachmentThumb({
  path,
  localUri,
  size,
  radius = 10,
  className,
  style,
  onMissing,
  contentFit = 'cover',
}: {
  path: string | null;
  localUri?: string | null;
  size?: number;
  radius?: number;
  className?: string;
  style?: StyleProp<ViewStyle>;
  onMissing?(missing: boolean): void;
  contentFit?: 'cover' | 'contain';
}) {
  const { url, missing } = useStorageUrl(path, localUri);
  React.useEffect(() => {
    onMissing?.(missing);
  }, [missing, onMissing]);
  const box = size ? { width: size, height: size } : null;
  return (
    <View
      className={cn('items-center justify-center overflow-hidden bg-muted', className)}
      style={[box, { borderRadius: radius }, style]}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      {url ? (
        <Image
          source={{ uri: url }}
          accessibilityIgnoresInvertColors
          style={{ width: '100%', height: '100%' }}
          contentFit={contentFit}
          transition={120}
          cachePolicy="disk"
          recyclingKey={path ?? localUri ?? undefined}
        />
      ) : (
        <Icon as={ImageIcon} size={20} className="text-muted-foreground" />
      )}
    </View>
  );
}
