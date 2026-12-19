import * as React from 'react';

import { ListRow } from '@/components/list-row';
import { Text } from '@/components/ui/text';
import { TestIds } from '@/constants/test-ids';

import { MS } from '../strings';

import type { ProjectSentence } from '../domain/project-history';

/**
 * Member events as rows of a `ListSection`, names in bold (J12 preview and J13). Returns the rows
 * themselves (not a wrapper) so the section draws the hairlines between them; with no events, one
 * muted line.
 */
export function projectHistoryRows(
  sentences: readonly (ProjectSentence & { time?: string | null })[],
): React.ReactElement[] {
  if (sentences.length === 0) {
    return [
      <Text
        key="empty"
        testID={TestIds.memberHistory.empty}
        variant="muted"
        className="px-gutter py-3"
      >
        {MS.history.empty}
      </Text>,
    ];
  }
  return sentences.map((s) => (
    <ListRow
      key={s.key}
      testID={TestIds.memberHistory.entry(s.key)}
      title={s.text}
      richTitle={
        <Text variant="footnote">
          {s.parts.map((p, j) => (
            <Text key={j} variant="footnote" className={p.bold ? 'font-semibold' : undefined}>
              {p.text}
            </Text>
          ))}
        </Text>
      }
      detail={
        s.time ? (
          <Text variant="caption" className="text-muted-foreground">
            {s.time}
          </Text>
        ) : null
      }
      accessibilityLabel={[s.text, s.time].filter(Boolean).join('. ')}
    />
  ));
}
