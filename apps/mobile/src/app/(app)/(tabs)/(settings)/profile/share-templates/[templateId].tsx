import { useLocalSearchParams } from 'expo-router';
import * as React from 'react';

import { ShareTemplateScreen } from '@/features/share-templates';

/** P16 WhatsApp template (F-4d ix): a built-in (read-only), mine, or `new` (`from` = copy of). */
export default function ShareTemplateRoute() {
  const { templateId = '', from } = useLocalSearchParams<{ templateId: string; from?: string }>();
  return <ShareTemplateScreen templateId={templateId} from={from} />;
}
