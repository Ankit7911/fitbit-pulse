const { withAppBuildGradle } = require("expo/config-plugins");

/**
 * Configures release signing in android/app/build.gradle using environment variables
 * (RELEASE_KEYSTORE_FILE, RELEASE_KEYSTORE_PASSWORD, RELEASE_KEY_ALIAS, RELEASE_KEY_PASSWORD),
 * falling back to signingConfigs.debug when those env vars are absent.
 */
module.exports = function withReleaseSigning(config) {
  return withAppBuildGradle(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes("RELEASE_KEYSTORE_FILE")) {
      contents = contents.replace(
        /signingConfigs\s*\{\s*debug\s*\{[^}]*\}\s*\}/m,
        (match) =>
          match.replace(
            /\}\s*$/,
            `    release {\n            if (System.getenv("RELEASE_KEYSTORE_FILE")) {\n                storeFile file(System.getenv("RELEASE_KEYSTORE_FILE"))\n                storePassword System.getenv("RELEASE_KEYSTORE_PASSWORD")\n                keyAlias System.getenv("RELEASE_KEY_ALIAS")\n                keyPassword System.getenv("RELEASE_KEY_PASSWORD")\n            }\n        }\n    }`
          )
      );
      contents = contents.replace(
        /(buildTypes\s*\{[\s\S]*?\brelease\s*\{[\s\S]*?)signingConfig\s+signingConfigs\.debug/,
        `$1signingConfig System.getenv("RELEASE_KEYSTORE_FILE") ? signingConfigs.release : signingConfigs.debug`
      );
      cfg.modResults.contents = contents;
    }
    return cfg;
  });
};
