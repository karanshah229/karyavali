import * as fs from 'node:fs';
import * as path from 'node:path';

import { Slot } from 'expo-router';
import { renderRouter, screen } from 'expo-router/testing-library';
import * as React from 'react';
import { Text } from 'react-native';

/**
 * Route resolution over the real src/app file tree: the project screen lives in the Projects tab
 * (`(tabs)/(projects)/project/[projectId]`) and task detail on the app stack
 * (`(app)/project/[projectId]/task/[taskId]`). Both have a `project` segment; this proves each URL
 * lands on the intended file and expo-router reports no conflict.
 */

const APP_DIR = path.resolve(__dirname, '../../app');

function routeFiles(dir: string, prefix = ''): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) return routeFiles(path.join(dir, entry.name), rel);
    return /\.tsx?$/.test(entry.name) && !/\.test\./.test(entry.name)
      ? [rel.replace(/\.tsx?$/, '')]
      : [];
  });
}

function mockTree(): Record<string, () => React.ReactElement> {
  const tree: Record<string, () => React.ReactElement> = {};
  for (const route of routeFiles(APP_DIR)) {
    if (route.endsWith('_layout')) {
      tree[route] = function Layout() {
        return <Slot />;
      };
    } else {
      tree[route] = function Route() {
        return <Text>{`route:${route}`}</Text>;
      };
    }
  }
  return tree;
}

describe('project routes', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest.spyOn(console, 'warn').mockImplementation(() => undefined);
  });
  afterEach(() => warn.mockRestore());

  const cases: [string, string][] = [
    ['/project/p1', '(app)/(tabs)/(projects)/project/[projectId]/index'],
    ['/project/p1/settings', '(app)/(tabs)/(projects)/project/[projectId]/settings'],
    ['/project/p1/statuses', '(app)/(tabs)/(projects)/project/[projectId]/statuses'],
    ['/project/p1/deleted', '(app)/(tabs)/(projects)/project/[projectId]/deleted'],
    ['/archived-projects', '(app)/(tabs)/(projects)/archived-projects'],
    ['/project/p1/task/t1', '(app)/project/[projectId]/task/[taskId]'],
    // D7/D8: New task (T3 draft) on the app stack, not a project called "new-task".
    ['/project/new-task', '(app)/project/new-task'],
    // D3: P1 Settings and its pages live in the Settings tab; URLs stay under /profile.
    ['/profile', '(app)/(tabs)/(settings)/profile/index'],
    ['/profile/notifications', '(app)/(tabs)/(settings)/profile/notifications'],
    ['/profile/groups/g1', '(app)/(tabs)/(settings)/profile/groups/[groupId]'],
  ];

  it.each(cases)('%s resolves to %s', async (url, file) => {
    await renderRouter(mockTree(), { initialUrl: url });
    expect(screen.getByText(`route:${file}`)).toBeTruthy();
    const conflicts = warn.mock.calls.filter((args) =>
      /conflict|ambiguous|same pattern/i.test(String(args[0])),
    );
    expect(conflicts).toEqual([]);
  });
});
