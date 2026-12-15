#!/usr/bin/env node
import { constants, closeSync, fstatSync, openSync, readSync } from 'node:fs';
import { isAbsolute } from 'node:path';
import { inspectButlerLiveDonor } from '../relay/butler-live-donor-receipt.mjs';

const PIN = Object.freeze({
  donorRepository: 'walidboulanouar/freefall',
  donorRevision: 'e0b2f1be2f5f8684e308940f31b69a8c8b5a5550',
  initialReceiverRepository: 'SalesSquad/internet-butler',
  initialReceiverRevision: 'aac4fb9376e52d999281397088bc22673b2f1a6e',
  host: 'conductor-rust-ci-04',
  job: 'f197cb762784c579',
  outputSha256: 'e04032dfcfa41ede2bd56c738f6e07d8ad3e133645818bf92e6aac02680b048e',
});
const LIMIT = 128 * 1024;
const held = (reason) => ({ status: 'held', reason, recipient_verified: false, replay_authorized: false });
const argv = process.argv.slice(2);
let result;
if (argv.length !== 2 || argv[0] !== '--receipt' || !isAbsolute(argv[1])) {
  result = held('exact_absolute_receipt_path_required');
} else if (!Number.isInteger(constants.O_NOFOLLOW) || !Number.isInteger(constants.O_NONBLOCK)) {
  result = held('safe_file_open_unavailable');
} else {
  let fd;
  try {
    fd = openSync(argv[1], constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    const before = fstatSync(fd);
    if (!before.isFile() || before.size < 1 || before.size > LIMIT) throw new Error('size');
    const buf = Buffer.alloc(LIMIT + 1);
    let used = 0;
    while (used < buf.length) {
      const n = readSync(fd, buf, used, buf.length - used, null);
      if (!n) break;
      used += n;
    }
    const after = fstatSync(fd);
    if (used !== before.size || used > LIMIT || after.size !== before.size
      || after.mtimeMs !== before.mtimeMs || after.ctimeMs !== before.ctimeMs) throw new Error('changed');
    const record = Object.fromEntries(Object.entries(PIN).filter(([k]) => k !== 'outputSha256'));
    const original = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(buf.subarray(0, used)));
    result = inspectButlerLiveDonor({ original, record, pinned: PIN });
  } catch {
    result = held('receipt_unavailable_or_invalid');
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}
process.stdout.write(JSON.stringify(result) + '\n');
if (result.status !== 'donor_evidence_consumed') process.exitCode = 2;
