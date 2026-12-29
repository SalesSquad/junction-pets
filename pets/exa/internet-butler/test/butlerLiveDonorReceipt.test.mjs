import assert from 'node:assert/strict';
import test from 'node:test';
import { createHash } from 'node:crypto';
import { inspectButlerLiveDonor } from '../relay/butler-live-donor-receipt.mjs';
function fixture() {
  const record={donorRepository:'walidboulanouar/freefall',donorRevision:'a'.repeat(40),initialReceiverRepository:'SalesSquad/internet-butler',
    initialReceiverRevision:'b'.repeat(40),host:'ci-test',job:'test-job'};
  const output_tail='bounded fixture test output';
  const pinned={...record,outputSha256:createHash('sha256').update(output_tail).digest('hex')};
  const original={authorized:true,execution_route:'owner_direct_shell',managed_work_dispatch:false,data:{
    host:record.host,job:record.job,terminal:true,running:false,job_state:'terminal',job_exit_code:0,output_tail,
    execution_next:{host:record.host,job:record.job,schema:'conductor.upcloud-execution-next/v1',next:'VERIFY_REQUIRED_GATE_AND_RECEIVER',
      observed:'WORKLOAD_EXIT_ZERO',workload_exit_code:0,source_binding:'caller_must_match_original_dispatch',
      gate_passed:false,recipient_verified:false,replay_authorized:false}}};
  return {record,pinned,original};
}
test('consumes authenticated terminal fixture as donor evidence only',()=>{
  const result=inspectButlerLiveDonor(fixture());
  assert.equal(result.status,'donor_evidence_consumed');
  assert.equal(result.receiver,'SalesSquad/junction-pets:pets/exa/internet-butler');
  assert.equal(result.recipient_verified,false);
  assert.equal(result.replay_authorized,false);
});
test('refuses mismatched donor, run and altered output',()=>{
  for(const twist of [f=>f.record.donorRevision='c'.repeat(40),f=>f.original.data.job='other',
    f=>f.original.data.output_tail+=' injected']) {
    const f=fixture();twist(f);assert.equal(inspectButlerLiveDonor(f).status,'held');
  }
});
test('refuses running, failed, and purported elevation of authority',()=>{
  for(const twist of [f=>f.original.data.running=true,f=>f.original.data.job_exit_code=1,
    f=>f.original.authorized=false,f=>f.original.data.execution_next.recipient_verified=true,
    f=>f.original.data.execution_next.replay_authorized=true]) {
    const f=fixture();twist(f);assert.deepEqual(inspectButlerLiveDonor(f),
      {status:'held',reason:'original_terminal_gate_unverified',recipient_verified:false,replay_authorized:false});
  }
});
