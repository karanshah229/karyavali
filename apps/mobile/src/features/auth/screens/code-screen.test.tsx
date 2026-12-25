import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { S } from '@/i18n';

import { CodeScreen, formatCountdown, resendSecondsLeft } from './code-screen';
import { confirmCode, startPhoneVerification } from '../data/phone-auth';
import { isPendingFresh, useOnboardingStore } from '../stores/onboarding';

const mockReplace = jest.fn();
const mockBack = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), back: mockBack, replace: mockReplace }),
}));
jest.mock('../data/phone-auth', () => ({
  startPhoneVerification: jest.fn(),
  confirmCode: jest.fn(),
}));

const confirm = confirmCode as jest.MockedFunction<typeof confirmCode>;
const start = startPhoneVerification as jest.MockedFunction<typeof startPhoneVerification>;

function setPending(sentAt = Date.now()) {
  useOnboardingStore.setState({
    pending: { e164: '+919000000001', region: 'IN', verificationId: 'vid', sentAt },
    autoCode: null,
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  setPending();
});

// Let async submit/resend work settle inside act so no update leaks into the next test.
afterEach(async () => {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
});

describe('CodeScreen (O4)', () => {
  it('shows where the code went and a disabled resend countdown', async () => {
    await render(<CodeScreen />);
    expect(screen.getByText('Sent to +91 90000 00001.')).toBeOnTheScreen();
    expect(screen.getByText(/Resend code in 0:(30|29)/)).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.code.resend)).toBeDisabled();
    expect(screen.getByLabelText('Verification code, 6 digits')).toBeOnTheScreen();
  });

  it('auto-submits on the 6th digit', async () => {
    confirm.mockResolvedValue();
    await render(<CodeScreen />);
    await fireEvent.changeText(screen.getByTestId(TestIds.code.codeInput), '12345');
    expect(confirm).not.toHaveBeenCalled();
    await fireEvent.changeText(screen.getByTestId(TestIds.code.codeInput), '123456');
    await waitFor(() => expect(confirm).toHaveBeenCalledWith('vid', '123456'));
  });

  it('does not change its look once the code is accepted (KD-72)', async () => {
    confirm.mockResolvedValue();
    await render(<CodeScreen />);
    await fireEvent.changeText(screen.getByTestId(TestIds.code.codeInput), '123456');
    await waitFor(() => expect(confirm).toHaveBeenCalled());
    await act(async () => {});
    // Still "checking": the screen is on its way out.
    expect(screen.getByLabelText(S.code.checking)).toBeOnTheScreen();
  });

  it('shows the wrong-code message', async () => {
    confirm.mockRejectedValue(
      Object.assign(new Error('x'), { code: 'auth/invalid-verification-code' }),
    );
    await render(<CodeScreen />);
    await fireEvent.changeText(screen.getByTestId(TestIds.code.codeInput), '000000');
    expect(
      await screen.findByText("That code didn't work. Check it and try again."),
    ).toBeOnTheScreen();
  });

  it('offers a new code when the code has expired', async () => {
    confirm.mockRejectedValue(Object.assign(new Error('x'), { code: 'auth/session-expired' }));
    start.mockResolvedValue('vid-2');
    await render(<CodeScreen />);
    await fireEvent.changeText(screen.getByTestId(TestIds.code.codeInput), '111111');
    expect(await screen.findByText('This code has expired.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(TestIds.code.sendNewCode));
    await waitFor(() =>
      expect(useOnboardingStore.getState().pending?.verificationId).toBe('vid-2'),
    );
    expect(start).toHaveBeenCalledWith(
      '+919000000001',
      expect.objectContaining({ forceResend: true }),
    );
  });

  it('enables resend after the countdown', async () => {
    setPending(Date.now() - 31_000);
    await render(<CodeScreen />);
    expect(screen.getByText('Resend code')).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.code.resend)).toBeEnabled();
  });

  it('submits a code read from the SMS (Android auto-retrieval)', async () => {
    confirm.mockResolvedValue();
    await render(<CodeScreen />);
    await act(async () => {
      useOnboardingStore.getState().setAutoCode('654321');
    });
    await waitFor(() => expect(confirm).toHaveBeenCalledWith('vid', '654321'));
  });

  it('"Change" goes back to the phone number', async () => {
    await render(<CodeScreen />);
    await fireEvent.press(screen.getByTestId(TestIds.code.change));
    expect(mockBack).toHaveBeenCalled();
  });

  it('goes to Phone number when nothing is pending', async () => {
    useOnboardingStore.setState({ pending: null });
    await render(<CodeScreen />);
    expect(mockReplace).toHaveBeenCalledWith('/phone');
  });
});

describe('countdown helpers', () => {
  it('formats m:ss and counts down from the provider timeout', () => {
    expect(formatCountdown(30)).toBe('0:30');
    expect(formatCountdown(65.2)).toBe('1:06');
    expect(formatCountdown(-1)).toBe('0:00');
    expect(resendSecondsLeft(0, 10_000)).toBe(20);
    expect(resendSecondsLeft(0, 40_000)).toBe(0);
  });

  it('treats a pending code as fresh for 5 minutes', () => {
    const p = { e164: '+91', region: 'IN', verificationId: 'v', sentAt: 0 };
    expect(isPendingFresh(p, 60_000)).toBe(true);
    expect(isPendingFresh(p, 6 * 60_000)).toBe(false);
    expect(isPendingFresh(null)).toBe(false);
  });
});
