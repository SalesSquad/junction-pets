#!/usr/bin/env node
// Parallel test runner for the root lane. Runs every test file Node's default
// discovery would find, except files under a nested package: a directory with
// its own package-lock.json (and therefore its own dependency tree, which the
// root `npm ci` does not install). Nested-package tests are NOT dropped; they
// run in the explicit nested lane (`npm run test:nested`, see
// scripts/run-nested-tests.mjs), which installs each nested package from its
// own lockfile before running exactly the files partitioned out here.
// Root-lane files run in two phases:
//   1. all files in parallel (concurrency = CPU count, override with TEST_CONCURRENCY);
//   2. files marked `// test:serial` alone, one at a time, after phase 1 has finished.
// A file needs the marker when its code under test snapshots ancestor directories
// (for example `/tmp`) and rejects any change to them: parallel tests that create
// temporary directories legitimately change those ancestors.
// Usage: node scripts/run-tests.mjs [--list] [extra node --test flags]
import {globSync, readFileSync} from 'node:fs';
import {availableParallelism} from 'node:os';
import {dirname, join} from 'node:path';
import {spawnSync} from 'node:child_process';

const PATTERNS = [
  '**/*.test.{cjs,mjs,js,cts,mts,ts}', '**/*-test.{cjs,mjs,js,cts,mts,ts}', '**/*_test.{cjs,mjs,js,cts,mts,ts}',
  '**/test-*.{cjs,mjs,js,cts,mts,ts}', '**/test.{cjs,mjs,js,cts,mts,ts}', '**/test/**/*.{cjs,mjs,js,cts,mts,ts}'
];
const MARKER = /^\/\/ test:serial\b/m;
const EXCLUDED = p => /(^|\/)(node_modules|\.git)(\/|$)/.test(p);

// Nested package roots: directories below the root carrying their own
// package-lock.json. Longest first, so a package nested inside another
// nested package owns its files.
export function nestedRoots(cwd = process.cwd()) {
  return globSync('**/package-lock.json', {cwd, exclude: EXCLUDED})
    .map(f => dirname(f))
    .filter(d => d !== '.')
    .sort((a, b) => b.length - a.length || a.localeCompare(b));
}

export function discover(cwd = process.cwd()) {
  const files = new Set();
  for (const pattern of PATTERNS) {
    for (const file of globSync(pattern, {cwd, exclude: EXCLUDED})) files.add(file);
  }
  const roots = nestedRoots(cwd);
  const nested = roots.map(root => ({root, parallel: [], serial: []}));
  const rootLane = {parallel: [], serial: []};
  for (const file of [...files].sort()) {
    const bucket = nested.find(n => file.startsWith(`${n.root}/`)) ?? rootLane;
    const phase = MARKER.test(readFileSync(join(cwd, file), 'utf8').slice(0, 4096)) ? 'serial' : 'parallel';
    bucket[phase].push(file);
  }
  return {...rootLane, nested: nested.sort((a, b) => a.root.localeCompare(b.root))};
}

function run(files, concurrency, extra) {
  if (!files.length) return 0;
  const r = spawnSync(process.execPath, ['--test', `--test-concurrency=${concurrency}`, ...extra, ...files], {stdio: 'inherit'});
  return r.status ?? 1;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2);
  const {parallel, serial, nested} = discover();
  if (args.includes('--list')) {
    console.log(JSON.stringify({
      parallel: parallel.length,
      serial,
      nested: nested.map(n => ({root: n.root, parallel: n.parallel.length, serial: n.serial}))
    }, null, 2));
    process.exit(0);
  }
  const concurrency = Number(process.env.TEST_CONCURRENCY) || availableParallelism();
  const a = run(parallel, concurrency, args);
  const b = run(serial, 1, args);
  process.exit(a || b);
}
