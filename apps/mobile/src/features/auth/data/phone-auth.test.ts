import { Platform } from 'react-native';

import { useLocaleStore } from '@/i18n';

import { startPhoneVerification } from './phone-auth';

// The browser version, beside the phone one (an import would resolve to the phone file).
const { startPhoneVerification: startOnWeb } =
  jest.requireActual<typeof import('./phone-auth.web')>('./phone-auth.web');

// Native (React Native Firebase): the order of calls shows the language is set before the SMS.
const mockCalls: string[] = [];
const mockNativeAuth = { settings: { appVerificationDisabledForTesting: false } };
const mockSetLanguageCode = jest.fn((_auth: unknown, code: string) => {
  mockCalls.push(`language ${code}`);
  return Promise.resolve();
});
jest.mock('@react-native-firebase/auth', () => ({
  PhoneAuthProvider: { credential: jest.fn() },
  signInWithCredential: jest.fn(),
  setLanguageCode: (a: unknown, code: string) => mockSetLanguageCode(a, code),
  signInWithPhoneNumber: jest.fn(() => {
    mockCalls.push('send');
    return Promise.resolve({ verificationId: 'ios-id' });
  }),
  verifyPhoneNumber: jest.fn(() => {
    mockCalls.push('send');
    return {
      on: (_event: string, listener: (s: { state: string; verificationId: string }) => void) =>
        listener({ state: 'sent', verificationId: 'android-id' }),
    };
  }),
}));
jest.mock('@/lib/firebase', () => ({ auth: () => mockNativeAuth }));

// Web (Firebase JS SDK): the language code is a property, read when the SMS is requested.
const mockWebAuth = {
  languageCode: null as string | null,
  settings: { appVerificationDisabledForTesting: false },
};
const mockSentInLanguage: (string | null)[] = [];
jest.mock('firebase/auth', () => ({
  PhoneAuthProvider: { credential: jest.fn() },
  RecaptchaVerifier: jest.fn(() => ({ clear: jest.fn() })),
  signInWithCredential: jest.fn(),
  signInWithPhoneNumber: jest.fn(() => {
    mockSentInLanguage.push(mockWebAuth.languageCode);
    return Promise.resolve({ verificationId: 'web-id' });
  }),
}));
jest.mock('@/lib/firebase/index.web', () => ({ auth: () => mockWebAuth }));

const NUMBER = '+919876543210';
const os = Platform.OS;

beforeEach(() => {
  mockCalls.length = 0;
  mockSentInLanguage.length = 0;
  mockSetLanguageCode.mockClear();
});
afterEach(() => {
  useLocaleStore.setState({ locale: 'en' });
  Platform.OS = os;
});

describe('sign-in SMS language (KD-32)', () => {
  it('iOS: sets the app language before sending', async () => {
    Platform.OS = 'ios';
    useLocaleStore.setState({ locale: 'hi' });
    await expect(startPhoneVerification(NUMBER)).resolves.toBe('ios-id');
    expect(mockCalls).toEqual(['language hi', 'send']);
  });

  it('Android: sets the app language before sending', async () => {
    Platform.OS = 'android';
    useLocaleStore.setState({ locale: 'de' });
    await expect(startPhoneVerification(NUMBER)).resolves.toBe('android-id');
    expect(mockCalls).toEqual(['language de', 'send']);
  });

  it('follows a language change between sends (resend after switching)', async () => {
    Platform.OS = 'android';
    useLocaleStore.setState({ locale: 'fr' });
    await startPhoneVerification(NUMBER);
    useLocaleStore.setState({ locale: 'en' });
    await startPhoneVerification(NUMBER, { forceResend: true });
    expect(mockCalls).toEqual(['language fr', 'send', 'language en', 'send']);
  });

  it('still sends the code when the language cannot be set', async () => {
    Platform.OS = 'ios';
    mockSetLanguageCode.mockImplementationOnce(() => Promise.reject(new Error('native')));
    await expect(startPhoneVerification(NUMBER)).resolves.toBe('ios-id');
    expect(mockCalls).toEqual(['send']);
  });

  it('web: requests the SMS in the app language', async () => {
    // The test runs in React Native's environment: a stand-in for the reCAPTCHA host element.
    const g = globalThis as { document?: unknown };
    const hadDocument = 'document' in g;
    const previous = g.document;
    g.document = {
      createElement: () => ({ remove: jest.fn() }),
      body: { appendChild: jest.fn() },
    };
    try {
      useLocaleStore.setState({ locale: 'hi' });
      await expect(startOnWeb(NUMBER)).resolves.toBe('web-id');
      useLocaleStore.setState({ locale: 'fr' });
      await startOnWeb(NUMBER);
      expect(mockSentInLanguage).toEqual(['hi', 'fr']);
    } finally {
      if (hadDocument) g.document = previous;
      else delete g.document;
    }
  });
});
