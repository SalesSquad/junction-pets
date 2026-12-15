import { createHash } from 'node:crypto';

// Offline-only preview, never executes a feature or changes Conductor authority.
export function inspectButlerLiveDonor({ original, record, pinned } = {}) {
  const held = (reason) => ({ status: 'held', reason, recipient_verified: false, replay_authorized: false });
  if (!original || !record || !pinned) return held('evidence_missing');
  const pin = (s) => typeof s === 'string' && /^[a-f0-9]{40}$/.test(s);
  for (const k of ['donorRepository','donorRevision','initialReceiverRepository','initialReceiverRevision','host','job']) {
    if (typeof pinned[k] !== 'string' || record[k] !== pinned[k]) return held('source_binding_mismatch');
  }
  if (!pin(record.donorRevision) || !pin(record.initialReceiverRevision)
    || record.donorRepository !== 'walidboulanouar/freefall'
    || record.initialReceiverRepository !== 'SalesSquad/internet-butler') return held('source_binding_invalid');
  const d = original.data, next = d?.execution_next;
  if (original.authorized !== true || original.managed_work_dispatch !== false || original.execution_route !== 'owner_direct_shell'
    || d?.host !== record.host || d.job !== record.job || next?.host !== record.host || next?.job !== record.job
    || d.terminal !== true || d.running !== false || d.job_state !== 'terminal' || d.job_exit_code !== 0
    || next.schema !== 'conductor.upcloud-execution-next/v1' || next.next !== 'VERIFY_REQUIRED_GATE_AND_RECEIVER'
    || next.observed !== 'WORKLOAD_EXIT_ZERO' || next.source_binding !== 'caller_must_match_original_dispatch'
    || next.workload_exit_code !== 0 || next.gate_passed !== false || next.recipient_verified !== false
    || next.replay_authorized !== false) return held('original_terminal_gate_unverified');
  if (typeof d.output_tail !== 'string' || Buffer.byteLength(d.output_tail) > 65536
    || !/^[a-f0-9]{64}$/.test(pinned.outputSha256 || '')
    || createHash('sha256').update(d.output_tail).digest('hex') !== pinned.outputSha256) return held('terminal_output_pin_mismatch');
  return { status: 'donor_evidence_consumed', scope: 'offline_test_receipt_only',
    receiver: 'SalesSquad/junction-pets:pets/exa/internet-butler',
    reason: 'product_and_original_work_binding_not_verified',
    recipient_verified: false, replay_authorized: false };
}
