import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, mkdirSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {dirname, join} from 'node:path';
import {discover, nestedRoots} from '../scripts/run-tests.mjs';

// The root lane must partition nested-package tests out, never drop them:
// root parallel + root serial + every nested lane = all discovered files.
test('discover partitions nested-package tests into their own lanes', t => {
  const dir = mkdtempSync(join(tmpdir(), 'junction-test-runner-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const write = (rel, body = '') => {
    mkdirSync(join(dir, dirname(rel)), {recursive: true});
    writeFileSync(join(dir, rel), body);
  };
  write('package-lock.json', '{}');
  write('tests/root.test.mjs');
  write('tests/root-serial.test.mjs', '// test:serial\n');
  write('node_modules/dep/dep.test.mjs');
  // Nested package with its own lockfile, plus one nested inside it.
  write('pets/x/package.json', '{}');
  write('pets/x/package-lock.json', '{}');
  write('pets/x/test/a.test.mjs');
  write('pets/x/test/b-serial.test.mjs', '// test:serial\n');
  write('pets/x/inner/package-lock.json', '{}');
  write('pets/x/inner/c.test.mjs');
  // Lockfile but no tests: still listed, so the lane is explicit.
  write('tools/empty/package-lock.json', '{}');

  assert.deepEqual(nestedRoots(dir).sort(),
    ['pets/x', 'pets/x/inner', 'tools/empty']);
  const {parallel, serial, nested} = discover(dir);
  assert.deepEqual(parallel, ['tests/root.test.mjs']);
  assert.deepEqual(serial, ['tests/root-serial.test.mjs']);
  assert.deepEqual(nested, [
    {root: 'pets/x', parallel: ['pets/x/test/a.test.mjs'], serial: ['pets/x/test/b-serial.test.mjs']},
    {root: 'pets/x/inner', parallel: ['pets/x/inner/c.test.mjs'], serial: []},
    {root: 'tools/empty', parallel: [], serial: []}
  ]);
  const total = parallel.length + serial.length +
    nested.reduce((n, lane) => n + lane.parallel.length + lane.serial.length, 0);
  assert.equal(total, 5);
});
