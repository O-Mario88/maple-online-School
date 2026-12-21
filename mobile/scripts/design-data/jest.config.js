// Runs only the design-data export (scripts/design-data/export.design.ts) with the app's Jest setup.
const app = require('../../package.json').jest;

module.exports = {
  ...app,
  rootDir: '../..',
  testMatch: ['<rootDir>/scripts/design-data/export.design.ts'],
  testPathIgnorePatterns: ['/node_modules/'],
  // A sample file to download or play is written by its path, as a picture is; the preset gives it a bare number.
  transform: { '^.+\\.(pdf|m4a|mp4)$': require.resolve('@react-native/jest-preset/jest/assetFileTransformer.js') },
  // The sample data loads a few images from assets/ (outside src/) through the @/assets alias.
  moduleNameMapper: { '^@/assets/(.*)$': '<rootDir>/assets/$1', ...app.moduleNameMapper },
};
