module.exports = function (api) {
  api.cache(true);
  return {
    // react-native-worklets/plugin is added automatically by babel-preset-expo (SDK 54+).
    presets: [['babel-preset-expo', { jsxImportSource: 'nativewind' }], 'nativewind/babel'],
    plugins: ['./babel-lucide.js'],
  };
};
