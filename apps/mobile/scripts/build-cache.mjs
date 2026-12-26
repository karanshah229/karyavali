/** Parts of an Android build, first match wins. */
const PARTS = [
  ['cpp', /CMake|externalNative|[Pp]refab|Ndk/],
  ['js', /JsAndAssets/],
  ['shrink', /R8|[Ss]hrink|optimize\w*Resources|[Pp]roguard/i],
  [
    'package',
    /^:app:(package|sign|bundle|build\w*PreBundle|merge\w*NativeLibs|strip\w*|assemble|produce)/,
  ],
  ['dex', /[Dd]ex|desugar/],
  ['compile', /:(compile|kapt|ksp)\w*/],
];

/**
 * Per part: wall seconds (overlapping tasks counted once), work seconds (sum) and task results.
 * Input: the lines task-times.init.gradle writes.
 */
export function summarizeTasks(tsv) {
  const tasks = tsv
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => {
      const [start, end, result, name] = line.split('\t');
      return { start: Number(start), end: Number(end), result, name };
    });
  const parts = {};
  const results = {};
  for (const task of tasks) {
    results[task.result] = (results[task.result] ?? 0) + 1;
    const part = PARTS.find(([, pattern]) => pattern.test(task.name))?.[0] ?? 'other';
    (parts[part] ??= []).push(task);
  }
  const summary = {};
  for (const [part, list] of Object.entries(parts)) {
    list.sort((a, b) => a.start - b.start);
    let wall = 0;
    let until = 0;
    for (const { start, end } of list) {
      wall += Math.max(0, end - Math.max(start, until));
      until = Math.max(until, end);
    }
    summary[part] = {
      wall: Math.round(wall / 1000),
      work: Math.round(list.reduce((sum, t) => sum + t.end - t.start, 0) / 1000),
    };
  }
  return { count: tasks.length, results, parts: summary };
}
