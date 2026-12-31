import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { useTimeStyleStore } from '@/i18n';
import { useAuthStore } from '@/stores/auth';

import { HistoryList } from './history-list';
import { buildHistoryGroups } from '../domain/history-groups';

import type { HistorySentence } from '../domain/history-sentences';

jest.mock('@/features/rules/data/rules', () => ({
  useRules: () => ({ data: [], loading: false }),
}));
jest.mock('@/hooks/use-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));

const NOW = new Date(2026, 11, 31, 17, 20).getTime();
const sentence = {
  key: 'e1',
  eventId: 'e1',
  actorId: 'amit',
  parts: [{ text: 'Amit', bold: true }, { text: ' archived this task' }],
  text: 'Amit archived this task',
  atMs: NOW - 9 * 3_600_000,
} as unknown as HistorySentence;
const entry = () => screen.getByLabelText(/^Amit archived/);

it('long-press shows the way of writing the time that is not chosen (KD-98)', async () => {
  useAuthStore.setState({ pid: 'me' });
  await render(<HistoryList groups={buildHistoryGroups([sentence], [], NOW, false)} />);
  const label = entry().props.accessibilityLabel;
  expect(label).toMatch(/^Amit archived this task, Thu 31 Dec 0?8:20/);
  expect(entry()).toHaveTextContent(/· 9 h ago$/);
  await fireEvent(entry(), 'longPress');
  expect(entry()).toHaveTextContent(/· Thu 31 Dec 0?8:20/);
  await fireEvent(entry(), 'longPress');

  await act(async () => useTimeStyleStore.getState().follow('me', 'date'));
  expect(entry()).toHaveTextContent(/· 31 Dec 0?8:20/);
  expect(entry().props.accessibilityLabel).toBe(label);
  await fireEvent(entry(), 'longPress');
  expect(entry()).toHaveTextContent(/· 9 h ago$/);
  await act(async () => useTimeStyleStore.getState().reset());
});
