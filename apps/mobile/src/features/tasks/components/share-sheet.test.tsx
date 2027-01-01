import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { AppState, Linking, Share } from 'react-native';

import { TestIds } from '@/constants/test-ids';
import { setShareTemplateUse } from '@/data/share-templates';

import { ShareSheet, type ShareSheetHandle } from './share-sheet';
import { logShare, useWhatsAppInstalled } from '../data/share';

jest.mock('../data/share', () => ({
  logShare: jest.fn(),
  useWhatsAppInstalled: jest.fn(() => true),
}));
jest.mock('expo-router', () => ({ router: { push: jest.fn() } }));
const mockTemplates: { data: { id: string; name: string; body: string }[] } = { data: [] };
const mockUses: { data: Record<string, unknown>[] } = { data: [] };
jest.mock('@/data/share-templates', () => ({
  useShareTemplates: () => ({ data: mockTemplates.data, loading: false }),
  useShareTemplateUses: () => ({ data: mockUses.data, loading: false }),
  setShareTemplateUse: jest.fn(),
}));

const info = {
  title: 'Buy router',
  shortId: 'HOME-12',
  projectName: 'Home setup',
  dueText: null,
  priorityLabel: null,
  statusName: 'To do',
  description: null,
  blockedBy: [],
};
const recipients = [
  { personId: 'amit', name: 'Amit', phoneE164: '+919000000001', dormant: false },
  { personId: 'rajesh', name: 'Rajesh', phoneE164: '+919000000002', dormant: true },
  { personId: 'priya', name: 'Priya', phoneE164: null, dormant: false },
];
const names = [
  { personId: 'me', name: 'Karan' },
  ...recipients.map((r) => ({ personId: r.personId, name: r.name })),
];

let appStateHandler: ((s: string) => void) | null = null;
beforeEach(() => {
  jest.clearAllMocks();
  mockTemplates.data = [];
  mockUses.data = [];
  appStateHandler = null;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    appStateHandler = handler as (s: string) => void;
    return { remove: jest.fn() } as never;
  });
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

const known = { titles: [] as string[], waiting: false, incomplete: false };
async function open(only?: string[], list = recipients, subtasks = known) {
  const ref = React.createRef<ShareSheetHandle>();
  await render(
    <ShareSheet
      ref={ref}
      projectId="p1"
      taskId="t1"
      info={info}
      recipients={list}
      assigneeNames={names}
      deepLink="karyavali://project/p1/task/t1"
      statusId="doing"
      subtasks={subtasks}
    />,
  );
  await act(async () => ref.current?.present(only ? { only } : undefined));
}

const goAndComeBack = async () => {
  await act(async () => appStateHandler?.('background'));
  await act(async () => appStateHandler?.('active'));
};

describe('ShareSheet (T11)', () => {
  it('ticks people with a number and dims the rest', async () => {
    await open();
    expect(screen.getByTestId(TestIds.share.send)).toHaveTextContent('Send to 2 people');
    expect(screen.getByTestId(TestIds.share.row('priya'))).toHaveTextContent(/No phone number/);
    expect(screen.getByTestId(TestIds.share.row('rajesh'))).toHaveTextContent(
      /Gets the install link/,
    );
    expect(screen.getByTestId(TestIds.share.preview)).toHaveTextContent(/Hi Amit,/);
  });

  it('runs the sequence with Next and records only opened people', async () => {
    await open();
    await fireEvent.press(screen.getByTestId(TestIds.share.send));
    expect(Linking.openURL).toHaveBeenCalledWith(
      expect.stringMatching(/^https:\/\/wa\.me\/919000000001\?text=Hi%20Amit/),
    );
    await goAndComeBack();
    expect(screen.getByTestId(TestIds.share.next)).toHaveTextContent('Next: Rajesh');
    expect(screen.getByTestId(TestIds.share.progress)).toHaveTextContent('1 of 2 sent');
    await fireEvent.press(screen.getByTestId(TestIds.share.nextSkip));
    expect(screen.getByTestId(TestIds.share.done)).toHaveTextContent('Shared with Amit');
    expect(logShare).toHaveBeenCalledWith({ projectId: 'p1', taskId: 't1', personIds: ['amit'] });
  });

  it('preselects only the people from the invite banner', async () => {
    await open(['rajesh']);
    expect(screen.getByTestId(TestIds.share.send)).toHaveTextContent('Send to Rajesh');
  });

  it('has the open subtasks, waits for them, and says when some are missing (KD-98)', async () => {
    await open(undefined, recipients, { ...known, titles: ['Compare prices'] });
    expect(screen.getByTestId(TestIds.share.preview)).toHaveTextContent(/Subtasks: Compare prices/);
    expect(screen.queryByTestId(TestIds.share.note)).toBeNull();
    await screen.unmount();
    await open(undefined, recipients, { ...known, waiting: true });
    expect(screen.getByTestId(TestIds.share.send)).toBeDisabled();
    await screen.unmount();
    await open(undefined, recipients, { ...known, incomplete: true });
    expect(screen.getByTestId(TestIds.share.send)).toBeEnabled();
    expect(screen.getByTestId(TestIds.share.note)).toHaveTextContent(/couldn't be loaded/);
    await screen.unmount();
    // Nothing to wait for or to say in a template without them.
    mockTemplates.data = [{ id: 'mine', name: 'Team', body: '{title}' }];
    mockUses.data = [
      { scope: 'global', projectId: null, statusId: null, taskId: null, templateId: 'mine' },
    ];
    await open(undefined, recipients, { titles: ['A'], waiting: true, incomplete: true });
    expect(screen.getByTestId(TestIds.share.send)).toBeEnabled();
    expect(screen.queryByTestId(TestIds.share.note)).toBeNull();
  });

  it('offers a chat picker when there is nobody else', async () => {
    await open(undefined, []);
    await fireEvent.press(screen.getByTestId(TestIds.share.send));
    expect(Linking.openURL).toHaveBeenCalledWith(
      expect.stringMatching(/^https:\/\/wa\.me\/\?text=/),
    );
    expect(logShare).not.toHaveBeenCalled();
  });

  it('falls back to the share sheet without WhatsApp', async () => {
    (useWhatsAppInstalled as jest.Mock).mockReturnValue(false);
    const share = jest
      .spyOn(Share, 'share')
      .mockResolvedValue({ action: 'sharedAction', activityType: undefined });
    await open();
    expect(screen.getByTestId(TestIds.share.send)).toHaveTextContent('Share');
    expect(screen.queryByTestId(TestIds.share.row('amit'))).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.share.send));
    expect(share).toHaveBeenCalledWith({ message: expect.not.stringContaining('Hi ') });
    (useWhatsAppInstalled as jest.Mock).mockReturnValue(true);
  });

  it('uses the most specific template and lets the user pick another for this share', async () => {
    mockTemplates.data = [{ id: 'mine', name: 'Team', body: 'Team: {title} for {name}' }];
    mockUses.data = [
      {
        scope: 'global',
        projectId: null,
        statusId: null,
        taskId: null,
        templateId: 'builtin_short',
      },
      { scope: 'status', projectId: 'p1', statusId: 'doing', taskId: null, templateId: 'mine' },
    ];
    await open();
    expect(screen.getByTestId(TestIds.shareTemplates.shareRow)).toHaveTextContent(/Team/);
    expect(screen.getByTestId(TestIds.share.preview)).toHaveTextContent(
      'Team: Buy router for Amit',
    );

    await fireEvent.press(screen.getByTestId(TestIds.shareTemplates.shareRow));
    await fireEvent.press(screen.getByTestId(TestIds.shareTemplates.shareOption('builtin_short')));
    expect(screen.getByTestId(TestIds.share.preview)).toHaveTextContent(
      /^Buy router\s+\(HOME-12\)/,
    );
    await fireEvent.press(screen.getByTestId(TestIds.shareTemplates.shareUseForTask));
    expect(setShareTemplateUse).toHaveBeenCalledWith(
      { scope: 'task', projectId: 'p1', taskId: 't1' },
      'builtin_short',
    );
    await fireEvent.press(screen.getByTestId(TestIds.share.send));
    expect(Linking.openURL).toHaveBeenCalledWith(
      expect.stringMatching(/text=\*Buy%20router\*%20%20\(HOME-12\)%0AOpen/),
    );
  });

  it('falls back to Detailed when the chosen template was deleted', async () => {
    mockUses.data = [
      { scope: 'task', projectId: 'p1', statusId: null, taskId: 't1', templateId: 'gone' },
    ];
    await open();
    expect(screen.getByTestId(TestIds.shareTemplates.shareRow)).toHaveTextContent(/Detailed/);
    expect(screen.getByTestId(TestIds.share.preview)).toHaveTextContent(/Hi Amit,/);
  });
});
