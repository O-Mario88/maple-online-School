// Runs only the platform audit's inventory (scripts/audit/inventory.audit.ts) with the app's Jest setup.
const app = require('../../package.json').jest;

module.exports = {
  ...app,
  rootDir: '../..',
  testMatch: ['<rootDir>/scripts/audit/*.audit.ts'],
  testPathIgnorePatterns: ['/node_modules/'],
  moduleNameMapper: { '^@/assets/(.*)$': '<rootDir>/assets/$1', ...app.moduleNameMapper },
};
