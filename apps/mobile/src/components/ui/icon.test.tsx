import { render } from '@testing-library/react-native';
import * as React from 'react';
import * as RN from 'react-native';

import { ICON_SIZE, Icon, iconSize, MAX_ICON_FONT_SCALE, scaledIconSize } from './icon';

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

describe('named icon sizes (P9: 16 / 20 / 24 only)', () => {
  it('maps sm / md / lg to the token scale', () => {
    expect(ICON_SIZE).toEqual({ sm: 16, md: 20, lg: 24 });
    expect(iconSize('md')).toBe(20);
    expect(iconSize(28)).toBe(28);
  });
});

describe('Icon scaleWithText', () => {
  afterEach(() => jest.restoreAllMocks());

  const sizeAt = async (
    fontScale: number,
    scaleWithText: boolean,
    size: React.ComponentProps<typeof Icon>['size'] = 20,
  ) => {
    jest
      .spyOn(RN, 'useWindowDimensions')
      .mockReturnValue({ width: 400, height: 800, scale: 2.625, fontScale });
    const Probe = jest.fn((_props: { size?: number }) => null);
    await render(
      <Icon as={Probe as unknown as LucideIcon} size={size} scaleWithText={scaleWithText} />,
    );
    return Probe.mock.calls.at(-1)?.[0].size;
  };

  it('scales an inline icon at 200 % font, capped', async () => {
    expect(await sizeAt(2, true)).toBe(30);
  });

  it('leaves a standalone icon fixed', async () => {
    expect(await sizeAt(2, false)).toBe(20);
  });

  it('resolves a named size, then scales it', async () => {
    expect(await sizeAt(1, false, 'lg')).toBe(24);
    expect(await sizeAt(2, true, 'sm')).toBe(24);
  });
});
