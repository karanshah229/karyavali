import { render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';
import { INDIA } from '@/lib/phone';

import { CountryPicker } from './country-picker';

const mockSim = { iso: null as string | null };
jest.mock('@/lib/notify-native', () => ({ simCountryIso: () => mockSim.iso }));
// Device locale says United States: it must never be suggested (D1).
jest.mock('expo-localization', () => ({ getLocales: () => [{ regionCode: 'US' }] }));

function open() {
  return render(
    <CountryPicker visible selected={INDIA} onSelect={jest.fn()} onClose={jest.fn()} />,
  );
}

describe('CountryPicker (O3) Suggested section', () => {
  it('shows no Suggested section when neither SIM nor network country is known', async () => {
    mockSim.iso = null;
    await open();
    expect(screen.queryByText('Suggested')).toBeNull();
    expect(screen.queryByTestId(TestIds.country.row('US'))).toBeNull();
  });

  it('shows no Suggested section when the SIM / network country is India (the default)', async () => {
    mockSim.iso = 'IN';
    await open();
    expect(screen.queryByText('Suggested')).toBeNull();
  });

  it('suggests the SIM / network country, not the device locale', async () => {
    mockSim.iso = 'GB';
    await open();
    expect(screen.getByText('Suggested')).toBeOnTheScreen();
    expect(screen.getByText('All countries')).toBeOnTheScreen();
    expect(screen.getAllByTestId(TestIds.country.row('GB')).length).toBeGreaterThanOrEqual(1);
  });
});
