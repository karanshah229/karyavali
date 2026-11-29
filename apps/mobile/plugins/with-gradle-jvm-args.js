// Expo config plugin: raises the Gradle daemon heap and metaspace in android/gradle.properties.
// The generated default (512 MB metaspace) runs out in D8 on this project
// ("OutOfMemoryError: Metaspace"), so every prebuild gets these values.
const { withGradleProperties } = require('expo/config-plugins');

const KEY = 'org.gradle.jvmargs';
const DEFAULT_VALUE = '-Xmx4096m -XX:MaxMetaspaceSize=1024m';

/** @type {import('expo/config-plugins').ConfigPlugin<{ jvmArgs?: string } | void>} */
module.exports = function withGradleJvmArgs(config, options) {
  const value = (options && options.jvmArgs) || DEFAULT_VALUE;
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter(
      (item) => !(item.type === 'property' && item.key === KEY),
    );
    cfg.modResults.push({ type: 'property', key: KEY, value });
    return cfg;
  });
};
