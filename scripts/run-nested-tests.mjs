#!/usr/bin/env node
// Nested-package test lane. A nested package is a directory with its own
// package-lock.json; the root `npm ci` does not install its dependencies, so
// its tests cannot run in the root lane (`npm test`, scripts/run-tests.mjs).
// This lane runs exactly the files the root lane partitions out, per package:
//   1. `npm ci --ignore-scripts` inside the package, from its own lockfile;
//   2. `node --test` on its discovered test files (parallel, then any
//      `// test:serial` files one at a time), from the package folder, as the
//      package's own `npm test` does: Internet Butler's tests start scripts by
//      a path relative to it.
// Packages with a lockfile but no discovered tests are listed and skipped.
// Usage: node scripts/run-nested-tests.mjs [--list] [--skip-install]
//          [nested/package/root ...] [-- extra node --test flags]
import {availableParallelism} from 'node:os';
import {join, relative} from 'node:path';
import {spawnSync} from 'node:child_process';
import {discover} from './run-tests.mjs';

const args = process.argv.slice(2);
const sep = args.indexOf('--');
const own = sep === -1 ? args : args.slice(0, sep);
const extra = sep === -1 ? [] : args.slice(sep + 1);
const list = own.includes('--list');
const skipInstall = own.includes('--skip-install');
const wanted = own.filter(a => !a.startsWith('--'));

const {nested} = discover();
const lanes = wanted.length ? nested.filter(n => wanted.includes(n.root)) : nested;
const unknown = wanted.filter(w => !nested.some(n => n.root === w));
if (unknown.length) {
  console.error(`not a nested package root (no package-lock.json): ${unknown.join(', ')}`);
  process.exit(2);
}
if (list) {
  console.log(JSON.stringify(lanes.map(n => ({
    root: n.root, parallel: n.parallel.length, serial: n.serial
  })), null, 2));
  process.exit(0);
}

const concurrency = Number(process.env.TEST_CONCURRENCY) || availableParallelism();
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
let failed = 0;
for (const lane of lanes) {
  const files = lane.parallel.length + lane.serial.length;
  if (!files) {
    console.log(`\n== nested lane ${lane.root}: no discovered tests, skipped`);
    if (wanted.length) failed = 1;
    continue;
  }
  console.log(`\n== nested lane ${lane.root}: ${files} test files`);
  if (!skipInstall) {
    const install = spawnSync(npm, ['ci', '--ignore-scripts', '--no-audit', '--no-fund'],
      {cwd: join(process.cwd(), lane.root), stdio: 'inherit'});
    if ((install.status ?? 1) !== 0) {
      console.error(`nested lane ${lane.root}: npm ci failed`);
      failed = 1;
      continue;
    }
  }
  for (const [phase, phaseFiles, phaseConcurrency] of [
    ['parallel', lane.parallel, concurrency],
    ['serial', lane.serial, 1]
  ]) {
    if (!phaseFiles.length) continue;
    const r = spawnSync(process.execPath,
      ['--test', `--test-concurrency=${phaseConcurrency}`, ...extra, ...phaseFiles.map(f => relative(lane.root, f))],
      {cwd: join(process.cwd(), lane.root), stdio: 'inherit'});
    if ((r.status ?? 1) !== 0) {
      console.error(`nested lane ${lane.root} (${phase}): tests failed`);
      failed = 1;
    }
  }
}
process.exit(failed);
