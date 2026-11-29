import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';

import { PhoneScreen } from './phone-screen';
import { startPhoneVerification } from '../data/phone-auth';
import { useOnboardingStore } from '../stores/onboarding';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), replace: jest.fn() }),
}));
jest.mock('expo-localization', () => ({ getLocales: () => [{ regionCode: 'IN' }] }));
jest.mock('../data/phone-auth', () => ({
  startPhoneVerification: jest.fn(),
  confirmCode: jest.fn(),
}));

const start = startPhoneVerification as jest.MockedFunction<typeof startPhoneVerification>;

beforeEach(() => {
  jest.clearAllMocks();
  useOnboardingStore.setState({ pending: null, autoCode: null, lastNumber: null });
});

describe('PhoneScreen (O2)', () => {
  it('keeps Send code disabled until the number is valid', async () => {
    await render(<PhoneScreen />);
    const send = screen.getByTestId(TestIds.phone.continue);
    expect(send).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId(TestIds.phone.numberInput), '98765');
    expect(send).toBeDisabled();
    await fireEvent.changeText(screen.getByTestId(TestIds.phone.numberInput), '9000000001');
    expect(send).toBeEnabled();
    expect(screen.getByLabelText('Country code, India, plus 91')).toBeOnTheScreen();
  });

  it('shows "too short" on blur', async () => {
    await render(<PhoneScreen />);
    const input = screen.getByTestId(TestIds.phone.numberInput);
    await fireEvent.changeText(input, '98765');
    await fireEvent(input, 'blur');
    expect(await screen.findByText('Check the number. It looks too short.')).toBeOnTheScreen();
  });

  it('sends the code and opens Enter code', async () => {
    start.mockResolvedValue('vid-1');
    await render(<PhoneScreen />);
    await fireEvent.changeText(screen.getByTestId(TestIds.phone.numberInput), '90000 00001');
    await fireEvent.press(screen.getByTestId(TestIds.phone.continue));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith('/code'));
    expect(start).toHaveBeenCalledWith('+919000000001', expect.any(Object));
    expect(useOnboardingStore.getState().pending).toMatchObject({
      e164: '+919000000001',
      region: 'IN',
      verificationId: 'vid-1',
    });
  });

  it('switches country when an international number is pasted', async () => {
    await render(<PhoneScreen />);
    await fireEvent.changeText(screen.getByTestId(TestIds.phone.numberInput), '+44 7700 900123');
    expect(screen.getByLabelText('Country code, United Kingdom, plus 44')).toBeOnTheScreen();
    expect(screen.getByTestId(TestIds.phone.continue)).toBeEnabled();
  });

  it('shows the rate-limit error from the auth service', async () => {
    start.mockRejectedValue(Object.assign(new Error('x'), { code: 'auth/too-many-requests' }));
    await render(<PhoneScreen />);
    await fireEvent.changeText(screen.getByTestId(TestIds.phone.numberInput), '9000000001');
    await fireEvent.press(screen.getByTestId(TestIds.phone.continue));
    expect(await screen.findByText('Too many tries. Try again later.')).toBeOnTheScreen();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it('prefills the last number ("Change" from Enter code)', async () => {
    useOnboardingStore.setState({ lastNumber: { e164: '+919000000002', region: 'IN' } });
    await render(<PhoneScreen />);
    expect(screen.getByTestId(TestIds.phone.continue)).toBeEnabled();
  });
});
