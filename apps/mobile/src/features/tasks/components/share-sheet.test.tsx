import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';
import { AppState, Linking, Share } from 'react-native';

import { TestIds } from '@/constants/test-ids';

import { ShareSheet, type ShareSheetHandle } from './share-sheet';
import { logShare, useWhatsAppInstalled } from '../data/share';

jest.mock('../data/share', () => ({
  logShare: jest.fn(),
  useWhatsAppInstalled: jest.fn(() => true),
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
  appStateHandler = null;
  jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, handler) => {
    appStateHandler = handler as (s: string) => void;
    return { remove: jest.fn() } as never;
  });
  jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
});

async function open(only?: string[], list = recipients) {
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
    expect(screen.getByTestId(TestIds.share.send)).toHaveTextContent('Share…');
    expect(screen.queryByTestId(TestIds.share.row('amit'))).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.share.send));
    expect(share).toHaveBeenCalledWith({ message: expect.not.stringContaining('Hi ') });
    (useWhatsAppInstalled as jest.Mock).mockReturnValue(true);
  });
});
