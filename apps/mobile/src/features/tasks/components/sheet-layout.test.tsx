import { act, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { SCRIM_LABEL, Sheet, type SheetRef } from '@/components/ui/sheet';
import { TestIds } from '@/constants/test-ids';
import type { TaskDoc } from '@/data/types';

import { AddRelationSheet, type AddRelationHandle } from './add-relation-sheet';

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
}));
jest.mock('@/data', () => ({
  millis: (v: unknown) => (typeof v === 'number' ? v : null),
  useVisibleCorpus: () => ({ projects: [], tasks: [] }),
}));

const task = {
  id: 't1',
  projectId: 'p1',
  title: 'Buy router',
  statusCategory: 'todo',
} as unknown as TaskDoc;

/**
 * Regression for the M2a device bug "T12 Add relation opens collapsed, only Cancel peeks": the
 * Sheet sizes to its content, so a body with flex: 1 has no height to fill and collapses. Sheet
 * bodies shrink (flexShrink: 1) instead, like the people picker.
 */
describe('sheet bodies size to their content', () => {
  it('T12 Add relation body shrinks instead of flex-1', async () => {
    const ref = React.createRef<AddRelationHandle>();
    await render(<AddRelationSheet ref={ref} task={task} relations={[]} onPick={jest.fn()} />);
    await act(async () => ref.current?.present());
    const body = screen.getByTestId(TestIds.addRelation.sheet);
    expect(body.props.className ?? '').not.toMatch(/\bflex-1\b/);
    const style = StyleSheet.flatten(body.props.style);
    expect(style.flex).toBeUndefined();
    expect(style.flexShrink).toBe(1);
    expect(screen.getByTestId(TestIds.addRelation.search)).toBeTruthy();
  });

  it('the scrim label differs from a sheet\'s own "Close" control (ux-spec 12.5)', async () => {
    const ref = React.createRef<SheetRef>();
    await render(
      <Sheet ref={ref} accessibilityLabel="People">
        <Pressable role="button" accessibilityLabel="Close" onPress={jest.fn()}>
          <Text>×</Text>
        </Pressable>
      </Sheet>,
    );
    await act(async () => ref.current?.present());
    // Android has no accessibilityViewIsModal: the scrim stays reachable there, so count it too.
    const all = { includeHiddenElements: true };
    expect(screen.getAllByLabelText('Close', all)).toHaveLength(1);
    expect(screen.getByLabelText(SCRIM_LABEL, all)).toBeTruthy();
    expect(SCRIM_LABEL).not.toBe('Close');
  });
});
