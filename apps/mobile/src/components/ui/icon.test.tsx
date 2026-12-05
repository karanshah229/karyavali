import { render } from '@testing-library/react-native';
import * as React from 'react';
import * as RN from 'react-native';

import { Icon, MAX_ICON_FONT_SCALE, scaledIconSize } from './icon';

import type { LucideIcon } from 'lucide-react-native';

describe('scaledIconSize (inline icons follow the font size, capped at 1.5x)', () => {
  it('keeps the designed size at 100 % and below', () => {
    expect(scaledIconSize(18, 1)).toBe(18);
    expect(scaledIconSize(18, 0.85)).toBe(18);
  });

  it('grows with the font scale', () => {
    expect(scaledIconSize(20, 1.3)).toBe(26);
  });

  it('caps at 1.5x', () => {
    expect(MAX_ICON_FONT_SCALE).toBe(1.5);
    expect(scaledIconSize(16, 2)).toBe(24);
    expect(scaledIconSize(16, 3.2)).toBe(24);
  });

  it('falls back to the designed size for a bad scale', () => {
    expect(scaledIconSize(16, Number.NaN)).toBe(16);
  });
});

describe('Icon scaleWithText', () => {
  afterEach(() => jest.restoreAllMocks());

  const sizeAt = async (fontScale: number, scaleWithText: boolean) => {
    jest
      .spyOn(RN, 'useWindowDimensions')
      .mockReturnValue({ width: 400, height: 800, scale: 2.625, fontScale });
    const Probe = jest.fn((_props: { size?: number }) => null);
    await render(
      <Icon as={Probe as unknown as LucideIcon} size={20} scaleWithText={scaleWithText} />,
    );
    return Probe.mock.calls.at(-1)?.[0].size;
  };

  it('scales an inline icon at 200 % font, capped', async () => {
    expect(await sizeAt(2, true)).toBe(30);
  });

  it('leaves a standalone icon fixed', async () => {
    expect(await sizeAt(2, false)).toBe(20);
  });
});
