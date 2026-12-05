import * as React from 'react';
import { View } from 'react-native';

import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';
import { cn } from '@/lib/utils';

import { MS } from '../strings';

import type { ProjectSentence } from '../domain/project-history';

/** Member events as sentences, names in bold (J12 preview and J13). */
export function ProjectHistoryList({
  sentences,
  compact,
}: {
  sentences: readonly (ProjectSentence & { time?: string | null })[];
  compact?: boolean;
}) {
  if (sentences.length === 0) {
    return (
      <Text testID={TestIds.memberHistory.empty} variant="muted" className="px-4 py-3">
        {MS.history.empty}
      </Text>
    );
  }
  return (
    <View>
      {sentences.map((s, i) => (
        <View
          key={s.key}
          testID={TestIds.memberHistory.entry(s.key)}
          accessible
          accessibilityLabel={[s.text, s.time].filter(Boolean).join('. ')}
          className={cn(
            'min-h-12 justify-center gap-0.5 px-4 py-2',
            i > 0 && !compact && 'border-t border-border',
          )}
        >
          <Text variant="footnote">
            {s.parts.map((p, j) => (
              <Text key={j} variant="footnote" className={p.bold ? 'font-semibold' : undefined}>
                {p.text}
              </Text>
            ))}
          </Text>
          {s.time ? (
            <Text variant="caption" className="text-muted-foreground">
              {s.time}
            </Text>
          ) : null}
        </View>
      ))}
    </View>
  );
}
