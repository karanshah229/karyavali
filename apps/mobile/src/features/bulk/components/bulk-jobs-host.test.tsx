import { act, render } from '@testing-library/react-native';
import * as React from 'react';

import { BulkJobsHost } from './bulk-jobs-host';

import type { JobDoc } from '../data/bulk-jobs';

let mockJobs: JobDoc[] = [];
const mockStarted = new Map<string, { onTryAgain?(keys: string[]): void }>();
jest.mock('../data/bulk-jobs', () => ({
  jobToastId: (id: string) => `job-${id}`,
  isRunning: (j: { state: string; updatedMs: number }) => j.state === 'running' && j.updatedMs > 0,
  startedJob: (id: string) => mockStarted.get(id),
  forgetJob: (id: string) => mockStarted.delete(id),
  readFailures: () =>
    Promise.resolve([{ projectId: 'home', taskId: 't9', title: 'Old', code: 'archived' }]),
  useBulkJobs: () => ({ data: mockJobs }),
}));
type ToastOptions = {
  id: string;
  description?: string;
  onDismiss?(): void;
  action?: { onClick(): void };
};
const mockToast = jest.fn();
jest.mock('@/components/ui/toast', () => ({
  toast: Object.assign((text: string, o: ToastOptions) => mockToast(text, o), {
    dismiss: jest.fn(),
  }),
}));

const job = (patch: Partial<JobDoc> = {}): JobDoc => ({
  id: 'j1',
  action: 'move',
  projectId: 'home',
  toProjectName: 'Garden',
  total: 250,
  done: 0,
  failed: 0,
  state: 'running',
  updatedMs: 1,
  ...patch,
});
const texts = () => mockToast.mock.calls.map(([text]) => text as string);
const last = () => mockToast.mock.calls.at(-1)?.[1] as ToastOptions;

async function show(...steps: JobDoc[][]) {
  mockJobs = steps[0] ?? [];
  const view = await render(<BulkJobsHost />);
  for (const jobs of steps.slice(1)) {
    mockJobs = jobs;
    await view.rerender(<BulkJobsHost />);
  }
  await act(async () => {});
}

beforeEach(() => {
  mockToast.mockClear();
  mockStarted.clear();
});

describe('BulkJobsHost (KD-62)', () => {
  it('shows how far it is, then the result, in one message', async () => {
    await show([job()], [job({ done: 40 })], [job({ done: 250, state: 'done' })]);
    expect(texts()).toEqual([
      'Moving 0 of 250 tasks to Garden',
      'Moving 40 of 250 tasks to Garden',
      'Moved 250 tasks to Garden',
    ]);
    expect(new Set(mockToast.mock.calls.map(([, o]) => (o as ToastOptions).id)).size).toBe(1);
  });

  it('names what could not be moved; Try again selects it where it was started', async () => {
    const onTryAgain = jest.fn();
    mockStarted.set('j1', { onTryAgain });
    await show([job()], [job({ done: 249, failed: 1, state: 'done' })]);
    expect(texts().at(-1)).toBe("Moved 249 tasks to Garden. 1 couldn't be moved.");
    expect(last().description).toBe('Old: it is archived');
    last().action?.onClick();
    expect(onTryAgain).toHaveBeenCalledWith(['home/t9']);
  });

  it('says what the job does: copies, or tasks shown elsewhere (KD-63)', async () => {
    await show(
      [job({ action: 'copy', done: 3 })],
      [job({ action: 'copy', done: 250, state: 'done' })],
      [job({ id: 'j2', action: 'link', done: 3 })],
      [job({ id: 'j2', action: 'link', done: 249, failed: 1, state: 'done' })],
    );
    expect(texts()).toEqual([
      'Copying 3 of 250 tasks to Garden',
      'Copied 250 tasks to Garden',
      'Adding 3 of 250 tasks to Garden',
      "Added 249 tasks to Garden. 1 couldn't be added.",
    ]);
  });

  it('stays quiet once closed, but still says how it ended', async () => {
    mockJobs = [job()];
    const view = await render(<BulkJobsHost />);
    last().onDismiss?.();
    mockJobs = [job({ done: 40 })];
    await view.rerender(<BulkJobsHost />);
    expect(mockToast).toHaveBeenCalledTimes(1);
    mockJobs = [job({ done: 250, state: 'done' })];
    await view.rerender(<BulkJobsHost />);
    await act(async () => {});
    expect(texts().at(-1)).toBe('Moved 250 tasks to Garden');
  });

  it('says nothing about jobs that ended before, or stopped long ago', async () => {
    await show([job({ state: 'done' }), job({ id: 'j2', updatedMs: 0 })]);
    expect(mockToast).not.toHaveBeenCalled();
  });
});
