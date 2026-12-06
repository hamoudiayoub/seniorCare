// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', '.expo/*', 'expo-env.d.ts'],
  },
  {
    rules: {
      eqeqeq: ['error', 'smart'],
      // TypeScript already resolves imports; these rules misread enums re-exported by Expo modules.
      'import/namespace': 'off',
      'import/named': 'off',
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },
]);
