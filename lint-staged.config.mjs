// Pre-commit: format staged files and lint staged code in the sub-project that owns them.
// Each sub-project runs its own prettier/eslint (scripts/lint-staged-run.mjs) so its
// config and plugins apply; everything else is formatted with the root prettier.
import path from 'node:path';

const PROJECTS = ['apps/mobile', 'functions', 'packages/shared'];
const CODE = /\.(c|m)?(j|t)sx?$/;

const toRel = (f) => path.relative(process.cwd(), f).split(path.sep).join('/');
const quote = (f) => JSON.stringify(f);

export default {
  '*': (absFiles) => {
    const files = absFiles.map(toRel);
    const cmds = [];
    const rest = new Set(files);
    for (const p of PROJECTS) {
      const mine = files.filter((f) => f.startsWith(`${p}/`));
      if (!mine.length) continue;
      mine.forEach((f) => rest.delete(f));
      cmds.push(`node scripts/lint-staged-run.mjs ${p} prettier ${mine.map(quote).join(' ')}`);
      const code = mine.filter((f) => CODE.test(f));
      if (code.length)
        cmds.push(`node scripts/lint-staged-run.mjs ${p} eslint ${code.map(quote).join(' ')}`);
    }
    if (rest.size) cmds.push(`prettier --write --ignore-unknown ${[...rest].map(quote).join(' ')}`);
    return cmds;
  },
};
