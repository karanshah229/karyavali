/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { builtInTemplate } from '@karyavali/shared';

import { TestIds } from '@/constants/test-ids';

import { SaveTemplateSheet } from './save-template-sheet';
import { TemplatePreview } from './template-preview';
import { TemplatesPage } from './templates-page';
import { builtInEntries } from '../domain/templates';

jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/components/ui/action-sheet', () => {
  const { View } = require('react-native');
  return {
    ControlledSheet: ({ open, children }: { open: boolean; children: React.ReactNode }) =>
      open ? <View>{children}</View> : null,
    ActionSheet: () => null,
  };
});

const mockSave = jest.fn();
let mockMine: { id: string; template: { name: string } }[] = [];
jest.mock('../data/templates', () => ({
  saveProjectTemplate: (...args: unknown[]) => mockSave(...args),
  deleteTemplate: jest.fn(),
  renameTemplate: jest.fn(),
  useMyTemplates: () => ({ data: mockMine, loading: false, error: null }),
  useTemplateProjectRules: () => ({
    data: [
      {
        id: 'r1',
        name: 'Rule',
        enabled: true,
        order: 'a',
        trigger: {},
        conditions: [],
        actions: [],
      },
    ],
    loading: false,
    error: null,
  }),
}));

jest.mock('@/data', () => ({
  useProject: () => ({
    data: {
      id: 'p1',
      name: 'Home',
      columns: [
        { id: 'a', name: 'To do', category: 'open', order: 'a' },
        { id: 'b', name: 'Done', category: 'done', order: 'b' },
      ],
      tags: { t1: { name: 'Bills', color: 'red' } },
      fieldDefs: {},
    },
    loading: false,
    missing: false,
    error: null,
  }),
  useBoardTasks: () => ({
    data: [
      { id: 'x', title: 'Fix tap', parentId: null, statusCategory: 'open' },
      { id: 'y', title: 'Paid', parentId: null, statusCategory: 'done' },
    ],
    loading: false,
    error: null,
  }),
}));

beforeEach(() => {
  mockSave.mockClear();
  mockMine = [];
});

describe('J23 TemplatePreview', () => {
  it('shows the sections of a built-in and uses it', async () => {
    const entry = builtInEntries().find((e) => e.id === 'trip')!;
    const onUse = jest.fn();
    const onSwitch = jest.fn();
    await render(
      <TemplatePreview
        entry={entry}
        includeStarterTasks
        onIncludeStarterTasks={onSwitch}
        onUse={onUse}
      />,
    );
    expect(screen.getByText('Statuses')).toBeTruthy();
    expect(screen.getByText('Planning')).toBeTruthy();
    expect(screen.getByText('Booking reference')).toBeTruthy();
    expect(screen.getByText('Starter tasks · 5')).toBeTruthy();
    expect(screen.queryByText('Rules')).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.templates.previewUse));
    expect(onUse).toHaveBeenCalled();
  });

  it('shows rule sentences for a saved template', async () => {
    const home = builtInTemplate('home')!;
    await render(
      <TemplatePreview
        entry={{
          kind: 'saved',
          id: 's1',
          subtitle: '3 statuses · 0 tasks',
          createdAtMs: 1,
          template: {
            ...home,
            rules: [
              {
                name: 'Finish',
                enabled: true,
                needsPerson: false,
                trigger: { type: 'subtasks_done' },
                conditions: [],
                actions: [{ kind: 'move', value: 'done' }],
              },
            ],
          },
        }}
        includeStarterTasks
        onIncludeStarterTasks={jest.fn()}
        onUse={jest.fn()}
      />,
    );
    expect(screen.getByText('When all subtasks are done, move the task to Done.')).toBeTruthy();
    expect(
      screen.getByText('Rules that name a person start paused until you choose one.'),
    ).toBeTruthy();
  });
});

describe('J22 TemplatesPage', () => {
  it('lists starters and picks blank', async () => {
    const onBlank = jest.fn();
    const onOpen = jest.fn();
    await render(<TemplatesPage chosenId="trip" saved={[]} onBlank={onBlank} onOpen={onOpen} />);
    await fireEvent.press(screen.getByTestId(TestIds.templates.row('event')));
    expect(onOpen).toHaveBeenCalledWith(expect.objectContaining({ id: 'event' }));
    await fireEvent.press(screen.getByTestId(TestIds.templates.blank));
    expect(onBlank).toHaveBeenCalled();
    expect(screen.queryByText('Your templates')).toBeNull();
  });
});

describe('J24 SaveTemplateSheet', () => {
  it('shows what is included and saves', async () => {
    const onClose = jest.fn();
    await render(<SaveTemplateSheet open onClose={onClose} projectId="p1" />);
    expect(screen.getByText('Statuses: To do, Done')).toBeTruthy();
    expect(screen.getByText('1 tag')).toBeTruthy();
    expect(screen.getByText('1 rule')).toBeTruthy();
    expect(screen.queryByText(/fields?$/)).toBeNull();
    expect(screen.getByText('Open tasks as starter tasks (1)')).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.saveTemplate.save));
    expect(mockSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: 'Home', includeOpenTasks: false, replaceId: null }),
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('asks before replacing a template with the same name', async () => {
    mockMine = [{ id: 'old', template: { name: 'home' } }];
    await render(<SaveTemplateSheet open onClose={jest.fn()} projectId="p1" />);
    await fireEvent.press(screen.getByTestId(TestIds.saveTemplate.save));
    expect(mockSave).not.toHaveBeenCalled();
    expect(screen.getByText('Replace "home"?')).toBeTruthy();
  });

  it('shows the limit at 20 templates', async () => {
    mockMine = Array.from({ length: 20 }, (_, i) => ({ id: `t${i}`, template: { name: `T${i}` } }));
    await render(<SaveTemplateSheet open onClose={jest.fn()} projectId="p1" />);
    expect(screen.getByTestId(TestIds.saveTemplate.limit)).toBeTruthy();
    await fireEvent.press(screen.getByTestId(TestIds.saveTemplate.save));
    expect(mockSave).not.toHaveBeenCalled();
  });
});
