import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import * as React from 'react';

import { CommentBody, spokenBody, spokenText } from './comment-row';

// Loads Reanimated through its dialog; the voice notes of a comment are not tested here.
jest.mock('@/features/voice', () => ({ voiceSupported: () => true }));
jest.mock('expo-linking', () => ({ openURL: jest.fn(() => Promise.resolve(true)) }));

const NAMES: Record<string, string> = { amit: 'Amit', _raj_: 'Raj' };
const nameOf = (id: string) => NAMES[id] ?? 'Someone';

/** All rendered strings joined, so marks split over several Text nodes still read as one line. */
function allText(): string {
  const out: string[] = [];
  const walk = (node: unknown) => {
    if (typeof node === 'string') out.push(node);
    else if (Array.isArray(node)) node.forEach(walk);
    else if (node && typeof node === 'object' && 'children' in node)
      walk((node as { children: unknown }).children);
  };
  walk(screen.toJSON());
  return out.join('');
}

describe('CommentBody (KD-29: comments show the notes markdown)', () => {
  it('renders a mention inside markdown as the highlighted name', async () => {
    await render(
      <CommentBody body={'## Done\n- asked **@{amit}** and @{_raj_}'} nameOf={nameOf} />,
    );
    const amit = screen.getByText('@Amit');
    expect(amit.props.className).toContain('text-primary');
    // An id with underscores is never read as _italic_.
    expect(screen.getByText('@Raj').props.className).toContain('text-primary');
    expect(allText()).not.toContain('@{');
    expect(allText()).not.toContain('**');
  });

  it('headings are scaled-down bold lines, not page headings', async () => {
    await render(<CommentBody body={'# Big\n### Small\nbody'} nameOf={nameOf} />);
    expect(screen.queryAllByRole('heading')).toHaveLength(0);
    expect(screen.getByText('Big')).toBeOnTheScreen();
    expect(screen.getByText('Small')).toBeOnTheScreen();
    expect(allText()).not.toContain('#');
  });

  it('renders bullets, nested and numbered lists', async () => {
    await render(<CommentBody body={'- one\n  - nested\n1. first'} nameOf={nameOf} />);
    expect(screen.getByText('one')).toBeOnTheScreen();
    expect(screen.getByText('nested')).toBeOnTheScreen();
    expect(screen.getByText('•', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.getByText('◦', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.getByText('1.')).toBeOnTheScreen();
  });

  it('opens web links and keeps a mention in the link text as a name', async () => {
    await render(
      <CommentBody
        body={'See [the PR for @{amit}](https://example.com/pr/1) or www.example.org'}
        nameOf={nameOf}
      />,
    );
    const links = screen.getAllByRole('link');
    expect(links).toHaveLength(2);
    await fireEvent.press(screen.getByText('the PR for @Amit'));
    expect(Linking.openURL).toHaveBeenCalledWith('https://example.com/pr/1');
  });

  it('never links unsafe schemes', async () => {
    await render(<CommentBody body={'[x](javascript:alert(1))'} nameOf={nameOf} />);
    expect(screen.queryAllByRole('link')).toHaveLength(0);
  });

  it('renders inline code and code blocks, names in them too', async () => {
    await render(
      <CommentBody body={'Run `npm run check`\n```\nping @{amit}\n```'} nameOf={nameOf} />,
    );
    expect(screen.getByText('npm run check')).toBeOnTheScreen();
    expect(screen.getByText('ping @Amit')).toBeOnTheScreen();
  });

  it('plain comments read as before', async () => {
    await render(<CommentBody body={'Can you check the router, @{amit}?'} nameOf={nameOf} />);
    expect(allText()).toBe('Can you check the router, @Amit?');
  });
});

describe('comment text for screen readers and copying', () => {
  it('screen readers get no markdown syntax and no at sign', () => {
    expect(spokenText('## Done\n- **asked** @{amit}', nameOf)).toBe('Done\nasked Amit');
  });

  it('Copy text keeps the markdown as written', () => {
    expect(spokenBody('## Done\n- **asked** @{amit}', nameOf)).toBe('## Done\n- **asked** Amit');
  });
});
