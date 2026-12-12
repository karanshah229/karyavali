import * as fs from 'fs';
import * as path from 'path';

/**
 * F-4d xv: `DateTimePickerAndroid.open({ design: 'material' })` needs an app theme
 * that inherits Theme.Material3. The app theme is AppCompat, so the material
 * picker crashes the app. Every Android picker must use the classic dialog,
 * which the datetimepicker config plugin themes.
 */
function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === '__fixtures__' ? [] : sourceFiles(full);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [full] : [];
  });
}

describe('Android date and time pickers', () => {
  const files = sourceFiles(path.join(__dirname, '..'));
  const pickers = files.filter((f) =>
    fs.readFileSync(f, 'utf8').includes('DateTimePickerAndroid.open'),
  );

  it('finds the picker call sites', () => {
    expect(pickers.length).toBeGreaterThanOrEqual(5);
  });

  it.each(pickers.map((f) => [path.relative(path.join(__dirname, '..'), f), f]))(
    '%s opens the classic dialog, not the Material 3 one',
    (_name, file) => {
      expect(fs.readFileSync(file, 'utf8')).not.toMatch(/design:\s*['"]material['"]/);
    },
  );
});
