#!/usr/bin/env node
import { inspectPinnedButlerLiveDonorFile } from '../relay/butler-live-donor-file.mjs';
const argv = process.argv.slice(2);
const result = inspectPinnedButlerLiveDonorFile(argv.length === 2 && argv[0] === '--receipt' ? argv[1] : undefined);
process.stdout.write(JSON.stringify(result) + '\n');
if (result.status !== 'donor_evidence_consumed') process.exitCode = 2;
