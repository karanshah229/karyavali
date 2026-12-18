import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';

import { DescriptionEditor } from './description-editor';
import { MarkdownView } from './markdown-view';

jest.mock('expo-clipboard', () => ({
  hasImageAsync: jest.fn(() => Promise.resolve(false)),
  getImageAsync: jest.fn(() => Promise.resolve(null)),
  addClipboardListener: jest.fn(() => ({ remove: jest.fn() })),
  removeClipboardListener: jest.fn(),
}));

describe('DescriptionEditor headings (KD-11)', () => {
  it('opens H1–H4 from Heading and sets the level of the current line', async () => {
    const onSave = jest.fn();
    await render(<DescriptionEditor value="Plan" onSave={onSave} />);
    await fireEvent.press(screen.getByTestId(TestIds.task.description));
    expect(screen.queryByTestId(TestIds.editor.headingLevels)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.editor.heading));
    expect(screen.getByLabelText('Heading 3')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(`${TestIds.editor.headingLevel}-3`));
    expect(screen.getByTestId(TestIds.task.descriptionInput).props.value).toBe('### Plan');
    // The row closes after a choice; choosing the same level again removes the heading.
    expect(screen.queryByTestId(TestIds.editor.headingLevels)).toBeNull();
    await fireEvent.press(screen.getByTestId(TestIds.editor.heading));
    await fireEvent.press(screen.getByTestId(`${TestIds.editor.headingLevel}-3`));
    expect(screen.getByTestId(TestIds.task.descriptionInput).props.value).toBe('Plan');
    await fireEvent(screen.getByTestId(TestIds.task.descriptionInput), 'blur');
    // Back to the saved text: nothing to write, so no History entry.
    expect(onSave).not.toHaveBeenCalled();
  });

  it('has no "Paste image" button when the clipboard holds no image', async () => {
    await render(
      <DescriptionEditor
        value=""
        onSave={jest.fn()}
        onPasteFiles={jest.fn(() => Promise.resolve({ added: 0, errors: [] }))}
      />,
    );
    await fireEvent.press(screen.getByTestId(TestIds.task.description));
    expect(screen.queryByTestId(TestIds.editor.pasteImage)).toBeNull();
  });
});

describe('MarkdownView (KD-11)', () => {
  it('renders heading levels, task items, quotes, code and strikethrough', async () => {
    await render(
      <MarkdownView
        source={'# One\n#### Four\n- [x] Packed\n> Said\n```\ncode()\n```\n~~old~~ `x`'}
      />,
    );
    expect(screen.getAllByRole('heading').map((h) => h.props.children)).toHaveLength(2);
    expect(screen.getByText('Packed')).toBeOnTheScreen();
    expect(screen.getByText('☑')).toBeOnTheScreen();
    expect(screen.getByText('Said')).toBeOnTheScreen();
    expect(screen.getByText('code()')).toBeOnTheScreen();
    expect(screen.getByText('old')).toBeOnTheScreen();
  });
});
