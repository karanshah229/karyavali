// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');
const prettierConfig = require('eslint-config-prettier/flat');
const a11y = require('eslint-plugin-react-native-a11y');

/** Accessibility rules from eslint-plugin-react-native-a11y's `all` preset, as errors. */
const a11yRules = Object.fromEntries(
  Object.keys(a11y.configs.all.rules).map((rule) => [rule, 'error']),
);

module.exports = defineConfig([
  expoConfig,
  {
    files: ['**/*.{js,jsx,ts,tsx,mts}'],
    plugins: { 'react-native-a11y': a11y },
    rules: {
      ...a11yRules,
      // Hints are optional extra help (Apple HIG, Android); requiring one on every labelled control
      // produces filler. Labels, roles and states stay mandatory.
      'react-native-a11y/has-accessibility-hint': 'off',
      'import/order': [
        'error',
        {
          groups: ['builtin', 'external', 'internal', ['parent', 'sibling', 'index'], 'type'],
          pathGroups: [
            { pattern: '@karyavali/**', group: 'internal', position: 'before' },
            { pattern: '@/**', group: 'internal' },
          ],
          pathGroupsExcludedImportTypes: ['builtin'],
          'newlines-between': 'always',
          alphabetize: { order: 'asc', caseInsensitive: true },
        },
      ],
      'import/no-duplicates': 'error',
      // KD-43: screens open one screen per tap; the guarded hook ignores repeat taps.
      'no-restricted-imports': [
        'error',
        {
          paths: [
            {
              name: 'expo-router',
              importNames: ['useRouter'],
              message: "Use useRouter from '@/hooks/use-router' (one screen per tap, KD-43).",
            },
          ],
        },
      ],
      'react/jsx-no-useless-fragment': ['error', { allowExpressions: true }],
    },
  },
  {
    // Node-side config files.
    files: ['*.config.js', 'metro.config.js', 'babel.config.js', 'scripts/**'],
    languageOptions: {
      globals: { __dirname: 'readonly', require: 'readonly', module: 'writable' },
    },
  },
  // Turns off rules that fight Prettier (formatting is Prettier's job, root .prettierrc).
  prettierConfig,
  {
    ignores: [
      'android/*',
      'ios/*',
      '.expo/*',
      'coverage/*',
      'dist/*',
      'expo-env.d.ts',
      'node_modules/*',
    ],
  },
]);
