import { fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { TestIds } from '@/constants/test-ids';

import { ProjectPeopleFilter } from './project-people-filter';
import { makeProject } from '../__fixtures__/tasks';
import { NO_PICKS, type Picks } from '../domain/project-people';

const F = TestIds.filters;
const names: Record<string, string> = { me: 'Asha', amit: 'Amit', ravi: 'Ravi' };
const directory = {
  person: (id: string) => ({
    personId: id,
    name: names[id] ?? 'Someone',
    avatarUrl: null,
    dormant: false,
    phoneE164: null,
    label: names[id] ?? 'Someone',
    isYou: id === 'me',
  }),
  nameOf: (id: string) => names[id] ?? 'Someone',
};

function Harness({
  projects,
  personIds = [],
  initial = NO_PICKS,
  people = 'involved',
}: {
  projects: ReturnType<typeof makeProject>[];
  personIds?: string[];
  initial?: Picks;
  people?: 'involved' | 'assigned';
}) {
  const [picks, setPicks] = React.useState(initial);
  return (
    <ProjectPeopleFilter
      open
      choices={{ projectIds: projects.map((p) => p.id), personIds }}
      picks={picks}
      onChange={(patch) => setPicks((p) => ({ ...p, ...patch }))}
      projectsById={new Map(projects.map((p) => [p.id, p]))}
      directory={directory}
      people={people}
      me="me"
    />
  );
}

const many = (n: number) =>
  Array.from({ length: n }, (_, i) => makeProject({ id: `p${i}`, name: `Project ${i}` }));

describe('ProjectPeopleFilter (KD-90)', () => {
  it('is one row until opened, then picks several', async () => {
    await render(<Harness projects={many(3)} />);
    const row = screen.getByTestId(F.projects.row);
    expect(row).toHaveProp('accessibilityLabel', 'Project, Any');
    expect(row).toBeCollapsed();
    expect(screen.queryByTestId(F.projects.option('p1'))).toBeNull();
    await fireEvent.press(row);
    expect(screen.getByTestId(F.projects.row)).toBeExpanded();
    // Few projects: no search box.
    expect(screen.queryByTestId(F.projects.search)).toBeNull();
    await fireEvent.press(screen.getByRole('checkbox', { name: 'Project 1' }));
    expect(screen.getByTestId(F.projects.option('p1'))).toBeChecked();
    expect(screen.getByLabelText('Project, Project 1')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(F.projects.option('p2')));
    expect(screen.getByLabelText('Project, 2 selected')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(F.projects.option('p1')));
    expect(screen.getByLabelText('Project, Project 2')).toBeOnTheScreen();
  });

  it('searches 50 projects', async () => {
    await render(<Harness projects={many(50)} />);
    await fireEvent.press(screen.getByTestId(F.projects.row));
    await fireEvent.changeText(screen.getByTestId(F.projects.search), 'project 42');
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    expect(screen.getByTestId(F.projects.option('p42'))).toBeOnTheScreen();
    await fireEvent.changeText(screen.getByTestId(F.projects.search), 'zzz');
    expect(screen.getByText('No matches')).toBeOnTheScreen();
  });

  it('keeps an archived or gone project that is picked, to take it off', async () => {
    await render(
      <Harness
        projects={[makeProject({ id: 'old', name: 'Old trip', archived: true })]}
        initial={{ projectIds: ['old', 'gone'], personIds: [] }}
      />,
    );
    await fireEvent.press(screen.getByTestId(F.projects.row));
    expect(screen.getByLabelText('Old trip, Archived')).toBeChecked();
    await fireEvent.press(screen.getByLabelText("A project you can't see"));
    expect(screen.getByLabelText('Project, Old trip')).toBeOnTheScreen();
    expect(screen.queryByTestId(F.projects.option('gone'))).toBeNull();
  });

  it('leaves out a section with nothing to choose', async () => {
    await render(<Harness projects={many(1)} personIds={['me']} />);
    expect(screen.queryByTestId(F.projects.row)).toBeNull();
    expect(screen.queryByTestId(F.people.row)).toBeNull();
  });

  it('My Tasks: people without me, and what a person means', async () => {
    await render(<Harness projects={[]} personIds={['me', 'ravi', 'amit']} />);
    expect(screen.getByText('Tasks they created or are also assigned to.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('People, Any'));
    expect(screen.getAllByRole('checkbox').map((r) => r.props.accessibilityLabel)).toEqual([
      'Amit',
      'Ravi',
    ]);
  });

  it('Search: "Assignee" with "Me" first', async () => {
    await render(<Harness projects={[]} personIds={['ravi', 'me']} people="assigned" />);
    await fireEvent.press(screen.getByLabelText('Assignee, Any'));
    expect(screen.getAllByRole('checkbox').map((r) => r.props.accessibilityLabel)).toEqual([
      'Me',
      'Ravi',
    ]);
  });
});
