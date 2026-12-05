/** Independent in-memory reference model for the dispatch ledger protocol. */
import { randomUUID } from 'node:crypto';
const hex = (v,n) => typeof v === 'string' && new RegExp(`^[a-f0-9]{${n}}$`).test(v);
const text = (v) => typeof v === 'string' && v.length > 0 && v.length <= 200;
export class BoundaryError extends Error {}
export class CollisionError extends BoundaryError {}
export class StaleLeaseError extends BoundaryError {}

export class DispatchModel {
  constructor() { this.clock=0; this.jobs=new Map(); this.effects=new Map(); this.results=new Map(); }
  advance(seconds) { if (!Number.isInteger(seconds)||seconds<0) throw new BoundaryError('seconds'); this.clock+=seconds; }
  enqueue(x) {
    if (![x.tenantId,x.petId,x.idempotencyKey].every(text)||!hex(x.sourceCommit,40)||!hex(x.inputSha256,64)) throw new BoundaryError('invalid enqueue');
    const key=`${x.tenantId}:${x.petId}:${x.idempotencyKey}`, old=[...this.jobs.values()].find(j=>j.key===key);
    if (old) { if(old.sourceCommit!==x.sourceCommit||old.inputSha256!==x.inputSha256) throw new CollisionError('idempotency collision'); return structuredClone(old); }
    const j={jobId:x.jobId??randomUUID(), key, tenantId:x.tenantId,petId:x.petId,sourceCommit:x.sourceCommit,inputSha256:x.inputSha256,
      state:'queued',attempts:0,maxAttempts:x.maxAttempts??3,priority:x.priority??0,fence:0,owner:null,expires:null,nextRun:this.clock};
    this.jobs.set(j.jobId,j); return structuredClone(j);
  }
  claim({tenantId,petId,workerId,leaseSeconds=45}) {
    if (![tenantId,petId,workerId].every(text)||!Number.isInteger(leaseSeconds)||leaseSeconds<1) throw new BoundaryError('scoped claim required');
    const eligible=[...this.jobs.values()].filter(j=>j.tenantId===tenantId&&j.petId===petId&&j.attempts<j.maxAttempts&&
      ((j.state==='queued'&&j.nextRun<=this.clock)||(j.state==='leased'&&j.expires<=this.clock)))
      .sort((a,b)=>b.priority-a.priority||a.nextRun-b.nextRun||a.jobId.localeCompare(b.jobId));
    const j=eligible[0]; if(!j)return null; j.state='leased';j.owner=workerId;j.expires=this.clock+leaseSeconds;j.fence++;j.attempts++;return structuredClone(j);
  }
  ticket(j){return {jobId:j.jobId,tenantId:j.tenantId,workerId:j.owner,fence:j.fence};}
  live(t){const j=this.jobs.get(t.jobId);if(!j||j.tenantId!==t.tenantId||j.owner!==t.workerId||j.fence!==t.fence||j.state!=='leased'||j.expires<=this.clock)throw new StaleLeaseError('stale lease');return j;}
  heartbeat(t,seconds=45){const j=this.live(t);j.expires=this.clock+seconds;return structuredClone(j);}
  recordEffect(t,x){const j=this.live(t);if(![x.key,x.scope].every(text)||!hex(x.payloadSha256,64)||!hex(x.grantSha256,64))throw new BoundaryError('invalid effect');
    const k=`${j.tenantId}:${x.key}`, old=this.effects.get(k);if(old){if(old.jobId!==j.jobId||old.scope!==x.scope||old.payloadSha256!==x.payloadSha256||old.grantSha256!==x.grantSha256)throw new CollisionError('effect collision');return structuredClone(old);}
    const e={jobId:j.jobId,key:x.key,scope:x.scope,payloadSha256:x.payloadSha256,grantSha256:x.grantSha256,state:'pending',receipt:null};this.effects.set(k,e);return structuredClone(e);}
  deliver(t,key,receipt){const j=this.live(t),e=this.effects.get(`${j.tenantId}:${key}`);if(!e||!hex(receipt,64)||(e.state==='delivered'&&e.receipt!==receipt))throw new StaleLeaseError('delivery denied');e.state='delivered';e.receipt=receipt;return structuredClone(e);}
  complete(t,digest){const j=this.live(t);if(!hex(digest,64)||[...this.effects.values()].some(e=>e.jobId===j.jobId&&e.state!=='delivered')||this.results.has(j.jobId))throw new StaleLeaseError('completion denied');j.state='completed';j.owner=null;j.expires=null;const r={jobId:j.jobId,fence:t.fence,resultSha256:digest};this.results.set(j.jobId,r);return structuredClone(r);}
  fail(t,retrySeconds=0){const j=this.live(t);j.state=j.attempts>=j.maxAttempts?'dead_letter':'queued';j.nextRun=this.clock+retrySeconds;j.owner=null;j.expires=null;return structuredClone(j);}
  recover(){const out=[];for(const j of this.jobs.values())if(j.state==='leased'&&j.expires<=this.clock){j.state=j.attempts>=j.maxAttempts?'dead_letter':'queued';j.owner=null;j.expires=null;j.nextRun=this.clock;out.push(structuredClone(j));}return out;}
}
