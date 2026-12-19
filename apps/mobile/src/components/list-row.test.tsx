import { fireEvent, render, screen } from '@testing-library/react-native';
import { Bell } from 'lucide-react-native';
import * as React from 'react';

import { Button } from '@/components/ui/button';
import { Text } from '@/components/ui/text';

import { ListGroupItem, ListRow, ListSection } from './list-row';

/** Whether a row draws the group's inset hairline: some ancestor of its title has the border. */
function hasHairline(title: string): boolean {
  type Node = { props: { style?: unknown }; parent: Node | null };
  let node: Node | null = screen.getByText(title) as unknown as Node;
  while (node) {
    const style = node.props.style as { borderTopWidth?: number } | undefined;
    if (style && !Array.isArray(style) && (style.borderTopWidth ?? 0) > 0) return true;
    node = node.parent;
  }
  return false;
}

jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
  __esModule: true,
  default: jest.fn(),
}));

// The module react-native's useWindowDimensions comes from (spying on the barrel export does not
// reach components that import it).
const useWindowDimensions = (
  jest.requireMock('react-native/Libraries/Utilities/useWindowDimensions') as { default: jest.Mock }
).default;
const atFontScale = (fontScale: number) =>
  useWindowDimensions.mockReturnValue({ width: 412, height: 915, scale: 2.625, fontScale });

describe('ListRow', () => {
  it('keeps the value to half the row so a long value cannot crush the title', async () => {
    atFontScale(1);
    await render(
      <ListRow title="Default completion" value="Anyone completes" onPress={() => {}} />,
    );
    expect(screen.getByText('Default completion')).toBeOnTheScreen();
    expect(screen.getByText('Anyone completes')).toHaveStyle({
      maxWidth: '50%',
      flexShrink: 1,
      textAlign: 'right',
    });
  });

  it('puts the value under the title at large text', async () => {
    atFontScale(2);
    await render(
      <ListRow title="Default completion" value="Anyone completes" onPress={() => {}} />,
    );
    const value = screen.getByText('Anyone completes');
    expect(value).not.toHaveStyle({ maxWidth: '50%' });
    // Same column as the title.
    expect(value.parent?.parent).toBe(screen.getByText('Default completion').parent?.parent);
  });

  it('reads title and value as one button', async () => {
    atFontScale(1);
    await render(<ListRow title="Appearance" value="System" onPress={() => {}} />);
    expect(screen.getByRole('button', { name: 'Appearance, System' })).toBeOnTheScreen();
  });

  it('reads a switch row as one switch and toggles from the whole row', async () => {
    atFontScale(1);
    const onCheckedChange = jest.fn();
    await render(
      <ListRow title="Comments" testID="row" switch={{ checked: true, onCheckedChange }} />,
    );
    expect(screen.getByRole('switch', { name: 'Comments' })).toHaveProp('accessibilityState', {
      checked: true,
    });
    await fireEvent.press(screen.getByTestId('row'));
    expect(onCheckedChange).toHaveBeenCalledWith(false);
  });

  it('shows the check on the selected choice and reads it as a checked radio', async () => {
    atFontScale(1);
    await render(<ListRow title="Dark" selected onPress={() => {}} />);
    expect(screen.getByRole('radio', { name: 'Dark' })).toHaveProp('accessibilityState', {
      checked: true,
      selected: true,
    });
  });

  it('keeps a trailing control its own element on a row that is not pressable', async () => {
    atFontScale(1);
    await render(
      <ListRow
        title="3 contacts shared"
        trailing={
          <Button variant="link" onPress={() => {}}>
            <Text>Choose more</Text>
          </Button>
        }
      />,
    );
    expect(screen.getByLabelText('3 contacts shared')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Choose more' })).toBeOnTheScreen();
  });

  it('keeps accessory controls outside the row button, each its own target', async () => {
    atFontScale(1);
    const onPress = jest.fn();
    const onMove = jest.fn();
    await render(
      <ListRow
        title="In progress"
        testID="row"
        onPress={onPress}
        accessory={
          <Button variant="ghost" onPress={onMove} accessibilityLabel="Move up">
            <Text>Up</Text>
          </Button>
        }
      />,
    );
    const row = screen.getByRole('button', { name: 'In progress' });
    expect(screen.getByRole('button', { name: 'Move up' })).not.toBe(row);
    // Not inside the row's button (no nested interactive elements on the web).
    let node = screen.getByRole('button', { name: 'Move up' }).parent;
    while (node) {
      expect(node).not.toBe(row);
      node = node.parent;
    }
    await fireEvent.press(screen.getByRole('button', { name: 'Move up' }));
    expect(onMove).toHaveBeenCalled();
    expect(onPress).not.toHaveBeenCalled();
  });

  it('reads a disabled row as disabled and ignores presses', async () => {
    atFontScale(1);
    const onPress = jest.fn();
    await render(<ListRow title="Asha" testID="row" selected={false} disabled onPress={onPress} />);
    expect(screen.getByRole('radio', { name: 'Asha' })).toHaveProp('accessibilityState', {
      checked: false,
      selected: false,
      disabled: true,
    });
    await fireEvent.press(screen.getByTestId('row'));
    expect(onPress).not.toHaveBeenCalled();
  });

  it('shows a rich title but reads the plain title', async () => {
    atFontScale(1);
    await render(
      <ListRow
        title="Amit left the project"
        richTitle={
          <Text>
            <Text className="font-semibold">Amit</Text> left the project
          </Text>
        }
      />,
    );
    expect(screen.getByLabelText('Amit left the project')).toBeOnTheScreen();
  });
});

describe('ListSection', () => {
  beforeEach(() => atFontScale(1));

  it('draws an inset hairline between rows, none above the first (O2)', async () => {
    await render(
      <ListSection header="General" footer="Footnote">
        <ListRow title="People" icon={Bell} onPress={() => {}} />
        {false}
        <>
          <ListRow title="Appearance" onPress={() => {}} />
          <ListRow title="Language" onPress={() => {}} />
        </>
      </ListSection>,
    );
    expect(hasHairline('People')).toBe(false);
    expect(hasHairline('Appearance')).toBe(true);
    expect(hasHairline('Language')).toBe(true);
    expect(screen.getByText('General')).toHaveProp('role', 'heading');
    expect(screen.getByText('Footnote')).toBeOnTheScreen();
  });

  it('draws no hairline on a row outside a group', async () => {
    await render(<ListRow title="Alone" onPress={() => {}} />);
    expect(hasHairline('Alone')).toBe(false);
  });

  it('takes the position from ListGroupItem in virtualised lists', async () => {
    await render(
      <>
        <ListGroupItem first last={false}>
          <ListRow title="First" />
        </ListGroupItem>
        <ListGroupItem first={false} last>
          <ListRow title="Second" />
        </ListGroupItem>
      </>,
    );
    expect(hasHairline('First')).toBe(false);
    expect(hasHairline('Second')).toBe(true);
  });

  it('carries the hairline under the accessory of a row that is not first', async () => {
    await render(
      <ListSection>
        <ListRow title="To do" onPress={() => {}} />
        <ListRow title="Done" onPress={() => {}} accessory={<Text>Up</Text>} />
      </ListSection>,
    );
    expect(hasHairline('Done')).toBe(true);
    expect(hasHairline('Up')).toBe(true);
  });
});
