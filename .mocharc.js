'use strict';

module.exports = {
  require: ['tsx/cjs'],
  extension: ['ts'],
  spec: ['test/**/*.test.ts'],
  reporter: process.env.MOCHA_REPORTER || 'spec',
  recursive: true,
  exit: true,
  checkLeaks: true,
};
