import { transformSync } from '@babel/core';

const run = (code: string) =>
  transformSync(code, {
    filename: 'x.tsx',
    configFile: false,
    babelrc: false,
    presets: ['@babel/preset-typescript'],
    plugins: ['./babel-lucide.js'],
  })?.code;

describe('babel-lucide', () => {
  it('imports each icon from its own file, other names of an icon included', () => {
    expect(
      run(`import { Bell, CheckCircle2 as Done } from 'lucide-react-native'; use(Bell, Done);`),
    ).toBe(
      [
        `import Bell from "lucide-react-native/icons/bell";`,
        `import Done from "lucide-react-native/icons/circle-check";`,
        `use(Bell, Done);`,
      ].join('\n'),
    );
  });

  it('leaves nothing of types', () => {
    expect(
      run(`import { Bell, type LucideIcon } from 'lucide-react-native';
        import type { LucideProps } from 'lucide-react-native';
        use(Bell);`),
    ).toBe(`import Bell from "lucide-react-native/icons/bell";\nuse(Bell);`);
  });

  it('stops on a name that is not an icon, and on the whole package', () => {
    expect(() => run(`import { Nope } from 'lucide-react-native'; use(Nope);`)).toThrow(
      'has no icon "Nope"',
    );
    expect(() => run(`import * as All from 'lucide-react-native'; use(All);`)).toThrow(
      'has no icon "*"',
    );
  });
});
