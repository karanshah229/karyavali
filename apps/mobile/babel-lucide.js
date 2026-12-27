const { readFileSync } = require('node:fs');
const path = require('node:path');

/**
 * `import { Bell } from 'lucide-react-native'` loads the package's list of all 1,700+ icons: Metro
 * keeps every file a module names, used or not. That was 30 % of the web app's code, read at every
 * start (KD-95). This turns each name into an import of its own file. The names, aliases included,
 * come from the package's list, so an unknown name stops the build.
 */
const PACKAGE = 'lucide-react-native';

function readFiles() {
  // The package exports only its main file, dist/cjs/lucide-react-native.js.
  const list = path.join(path.dirname(require.resolve(PACKAGE)), '../esm/lucide-react-native.mjs');
  const files = new Map();
  for (const [, names, file] of readFileSync(list, 'utf8').matchAll(
    /export \{([^}]*)\} from '\.\/icons\/([\w-]+)\.mjs'/g,
  ))
    for (const [, name] of names.matchAll(/default as (\w+)/g)) files.set(name, file);
  return files;
}

module.exports = function lucideFiles({ types: t }) {
  let files;
  return {
    name: 'lucide-files',
    visitor: {
      ImportDeclaration(nodePath) {
        const { node } = nodePath;
        if (node.source.value !== PACKAGE || node.importKind === 'type') return;
        files ??= readFiles();
        const imports = node.specifiers.flatMap((s) => {
          if (s.importKind === 'type') return [];
          const name = t.isImportSpecifier(s) ? (s.imported.name ?? s.imported.value) : null;
          // A type without the word `type` is only used in types; TypeScript's own step drops it.
          if (name && /^Lucide(Icon|Props)$/.test(name)) return [];
          const file = name && files.get(name);
          if (!file) throw nodePath.buildCodeFrameError(`${PACKAGE} has no icon "${name ?? '*'}"`);
          return [
            t.importDeclaration(
              [t.importDefaultSpecifier(t.identifier(s.local.name))],
              t.stringLiteral(`${PACKAGE}/icons/${file}`),
            ),
          ];
        });
        nodePath.replaceWithMultiple(imports);
      },
    },
  };
};
