import * as fs from 'fs';
import * as path from 'path';

/**
 * F-5p: every "Archive project" alert shows its Archive button in the destructive colour.
 * The alert is opened from Project settings, the project ⋯ menu and the Projects list.
 */
const SRC = path.join(__dirname, '..', '..');
const SCREENS = [
  'features/projects/screens/project-settings-screen.tsx',
  'features/board/screens/project-screen.tsx',
  'features/projects/screens/projects-screen.tsx',
];
const ARCHIVE_LABEL = /confirmLabel=\{(BS\.archiveProject\.confirm|PS\.settings\.archiveConfirm)\}/;

function archiveDialogs(file: string): string[] {
  const source = fs.readFileSync(path.join(SRC, file), 'utf8');
  return (source.match(/<ConfirmDialog\b[\s\S]*?\/>/g) ?? []).filter((d) => ARCHIVE_LABEL.test(d));
}

describe('Archive project alert (F-5p)', () => {
  it.each(SCREENS)('%s uses the destructive Archive button', (file) => {
    const dialogs = archiveDialogs(file);
    expect(dialogs).toHaveLength(1);
    expect(dialogs[0]).toMatch(/^\s*destructive$/m);
  });
});
