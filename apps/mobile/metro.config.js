// https://docs.expo.dev/guides/customizing-metro
const path = require('path');

const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const projectRoot = __dirname;
const sharedRoot = path.resolve(projectRoot, '../../packages/shared');

const config = getDefaultConfig(projectRoot);

// @karyavali/shared is pure TypeScript in ../../packages/shared/src (not an npm workspace, not
// installed). Metro must watch it and resolve the bare specifier to its source.
config.watchFolders = [...(config.watchFolders ?? []), sharedRoot];
config.resolver.extraNodeModules = {
  ...config.resolver.extraNodeModules,
  '@karyavali/shared': path.join(sharedRoot, 'src'),
};
// Modules imported from packages/shared resolve against this app's node_modules only.
config.resolver.nodeModulesPaths = [path.join(projectRoot, 'node_modules')];

const escapeRegExp = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const anchored = (dir) =>
  new RegExp(
    `^${path.resolve(projectRoot, dir).split(/[/\\]/).map(escapeRegExp).join('[/\\\\]')}[/\\\\]`,
  );
// Keep Metro out of generated native projects and build output (Gradle writes short-lived
// socket files there that crash Metro's watcher on Windows), and out of packages/shared's own
// dev tooling.
config.resolver.blockList = [
  ...['android', 'ios', 'dist', 'coverage'].map(anchored),
  ...['node_modules', 'coverage', 'test'].map((dir) => anchored(path.join(sharedRoot, dir))),
];

module.exports = withNativeWind(config, { input: './global.css', inlineRem: 16 });
