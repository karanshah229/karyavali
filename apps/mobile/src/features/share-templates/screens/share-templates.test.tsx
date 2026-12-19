/* eslint-disable @typescript-eslint/no-require-imports -- jest.mock factories must use require. */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import {
  createShareTemplate,
  deleteShareTemplate,
  setShareTemplateUse,
  updateShareTemplate,
} from '@/data/share-templates';

import { AUTOSAVE_MS, ShareTemplateScreen } from './share-template-screen';
import { ShareTemplatesScreen } from './share-templates-screen';
import { samplePreview, setPreviewTask } from '../domain/templates';

const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn() };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  router: { push: jest.fn() },
  Stack: { Screen: require('@/features/tasks/__fixtures__/stubs').StackScreenStub },
}));
jest.mock(
  '@/components/ui/alert-dialog',
  () => require('@/features/tasks/__fixtures__/stubs').alertDialogStub,
);
jest.mock('@/components/ui/action-sheet', () => {
  const { Pressable, Text, View } = require('react-native');
  return {
    ActionSheet: ({
      open,
      actions,
    }: {
      open: boolean;
      actions: { key: string; label: string; testID?: string; onPress(): void }[];
    }) =>
      open ? (
        <View>
          {actions.map((a) => (
            <Pressable accessibilityRole="button" key={a.key} testID={a.testID} onPress={a.onPress}>
              <Text>{a.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null,
  };
});
jest.mock('@/features/tasks/components/option-menu', () => ({ OptionMenu: () => null }));
jest.mock('@/features/tasks/data/share', () => ({
  logShare: jest.fn(),
  useWhatsAppInstalled: () => true,
}));
const mockOwn: { data: { id: string; name: string; body: string; createdAtMs: number }[] } = {
  data: [],
};
const mockUses: { data: Record<string, unknown>[] } = { data: [] };
jest.mock('@/data/share-templates', () => ({
  useShareTemplates: () => ({ data: mockOwn.data, loading: false }),
  useShareTemplateUses: () => ({ data: mockUses.data, loading: false }),
  setShareTemplateUse: jest.fn(),
  createShareTemplate: jest.fn(() => 'new1'),
  updateShareTemplate: jest.fn(),
  deleteShareTemplate: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockOwn.data = [];
  mockUses.data = [];
  setPreviewTask(null);
});

describe('P15 WhatsApp templates', () => {
  it('lists the built-ins and mine, and sets the default', async () => {
    mockOwn.data = [{ id: 't1', name: 'Team', body: 'Hi {name}', createdAtMs: 1 }];
    await render(<ShareTemplatesScreen />);
    expect(screen.getByTestId(TestIds.shareTemplates.defaultRow)).toHaveTextContent(/Detailed/);
    for (const id of ['builtin_detailed', 'builtin_short', 'builtin_reminder', 't1'])
      expect(screen.getByTestId(TestIds.shareTemplates.row(id))).toBeTruthy();

    await fireEvent.press(screen.getByTestId(TestIds.shareTemplates.defaultRow));
    await fireEvent.press(screen.getByTestId(TestIds.shareTemplates.pickerOption('t1')));
    expect(setShareTemplateUse).toHaveBeenCalledWith({ scope: 'global' }, 't1');

    await fireEvent.press(screen.getByTestId(TestIds.shareTemplates.row('builtin_short')));
    expect(mockRouter.push).toHaveBeenCalledWith('/profile/share-templates/builtin_short');
  });

  it('makes a new template from the floating "+", not from the header (KD-30)', async () => {
    await render(<ShareTemplatesScreen />);
    const fab = screen.getByRole('button', { name: 'New template' });
    expect(fab.props.testID).toBe(TestIds.shareTemplates.new);
    // One "New template" control: the header has no "+" any more.
    expect(screen.getAllByTestId(TestIds.shareTemplates.new)).toHaveLength(1);
    await fireEvent.press(fab);
    expect(mockRouter.push).toHaveBeenCalledWith('/profile/share-templates/new');
  });

  it('takes the floating "+" away at 20 templates, the footnote says why', async () => {
    mockOwn.data = Array.from({ length: 20 }, (_, i) => ({
      id: `t${i}`,
      name: `T${i}`,
      body: 'x',
      createdAtMs: i,
    }));
    await render(<ShareTemplatesScreen />);
    expect(screen.getByTestId(TestIds.shareTemplates.limit)).toBeTruthy();
    expect(screen.queryByTestId(TestIds.shareTemplates.new)).toBeNull();
  });
});

describe('P16 WhatsApp template', () => {
  it('shows a built-in read-only with a preview and Make a copy', async () => {
    await render(<ShareTemplateScreen templateId="builtin_short" />);
    expect(screen.getByTestId(TestIds.shareTemplates.builtinNote)).toBeTruthy();
    expect(screen.queryByTestId(TestIds.shareTemplates.nameInput)).toBeNull();
    expect(screen.getByTestId(TestIds.shareTemplates.preview)).toHaveTextContent(
      /Buy router\s+\(HOME-12\)/,
    );
    await fireEvent.press(screen.getByTestId(TestIds.shareTemplates.copy));
    expect(mockRouter.push).toHaveBeenCalledWith('/profile/share-templates/new?from=builtin_short');
  });

  it('creates a copy with one Create button and fields inserted at the cursor', async () => {
    await render(<ShareTemplateScreen templateId="new" from="builtin_short" />);
    expect(screen.getByTestId(TestIds.shareTemplates.nameInput).props.value).toBe('Short (copy)');
    const bodyInput = screen.getByTestId(TestIds.shareTemplates.bodyInput);
    await fireEvent.changeText(bodyInput, 'Hi  ');
    await fireEvent(bodyInput, 'selectionChange', {
      nativeEvent: { selection: { start: 3, end: 3 } },
    });
    await fireEvent.press(screen.getByTestId(TestIds.shareTemplates.variable('name')));
    expect(screen.getByTestId(TestIds.shareTemplates.bodyInput).props.value).toBe('Hi {name} ');
    expect(screen.getByTestId(TestIds.shareTemplates.preview)).toHaveTextContent('Hi Rajesh');
    await fireEvent.press(screen.getByTestId(TestIds.shareTemplates.create));
    expect(createShareTemplate).toHaveBeenCalledWith({
      name: 'Short (copy)',
      body: 'Hi {name} ',
      copiedFrom: 'builtin_short',
      existingCount: 0,
    });
    expect(mockRouter.replace).toHaveBeenCalledWith('/profile/share-templates/new1');
    expect(updateShareTemplate).not.toHaveBeenCalled();
  });

  it('autosaves mine, flags empty and unknown fields, and deletes after the alert', async () => {
    jest.useFakeTimers();
    mockOwn.data = [{ id: 't1', name: 'Team', body: 'Hi {name}', createdAtMs: 1 }];
    setPreviewTask({ ...samplePreview(), taskTitle: 'Water the plants' });
    await render(<ShareTemplateScreen templateId="t1" />);
    expect(screen.getByText('With Water the plants')).toBeTruthy();

    await fireEvent.changeText(
      screen.getByTestId(TestIds.shareTemplates.bodyInput),
      '{foo} {title}',
    );
    expect(screen.getByTestId(TestIds.shareTemplates.unknown)).toHaveTextContent(/\{foo\}/);
    await act(async () => jest.advanceTimersByTime(AUTOSAVE_MS));
    expect(updateShareTemplate).toHaveBeenCalledWith('t1', { body: '{foo} {title}' });

    await fireEvent.changeText(screen.getByTestId(TestIds.shareTemplates.nameInput), ' ');
    expect(screen.getByTestId(TestIds.shareTemplates.error)).toHaveTextContent(/needs a name/);
    await act(async () => jest.advanceTimersByTime(AUTOSAVE_MS));
    expect(updateShareTemplate).toHaveBeenCalledTimes(1);

    await fireEvent.press(screen.getByTestId(TestIds.shareTemplates.delete));
    await fireEvent.press(screen.getByTestId(TestIds.shareTemplates.deleteConfirm));
    expect(deleteShareTemplate).toHaveBeenCalledWith('t1', []);
    expect(mockRouter.back).toHaveBeenCalled();
    jest.useRealTimers();
  });

  it('says when a template was deleted', async () => {
    await render(<ShareTemplateScreen templateId="gone" />);
    expect(screen.getByText('This template was deleted.')).toBeTruthy();
  });
});
