// Run the full suite once per supported Mongoose major (aliased dev dependencies).
import { spawnSync } from 'node:child_process';

const majors = (process.env.MONGOOSE_VERSIONS ?? '6,7,8,9').split(',');
let failed = false;
for (const major of majors) {
  console.log(`\n=== mongoose ${major} ===`);
  const { status } = spawnSync('npx', ['mocha'], {
    stdio: 'inherit',
    env: { ...process.env, MONGOOSE_VERSION: major, MOCHA_REPORTER: process.env.MOCHA_REPORTER ?? 'dot' },
  });
  if (status !== 0) {
    failed = true;
    console.error(`mongoose ${major}: FAILED`);
  }
}

process.exit(failed ? 1 : 0);
