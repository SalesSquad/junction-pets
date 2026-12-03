// Independent reconstruction of the synthetic settlement state machine.
export function reconcile(input) {
  if (input?.schemaVersion !== 1) throw new Error('unsupported input schema');
  const orders = new Map(input.orders.map(x => [x.orderId,x]));
  const grouped = new Map([...orders.keys()].map(k=>[k,[]])); const orphans=[];
  const eventOwners=new Map(), attemptOwners=new Map(), receiptOwners=new Map();
  const add=(map,key,owner)=>{const rows=map.get(key)||[];rows.push(owner);map.set(key,rows)};
  for(const e of input.events){ add(eventOwners,e.eventId,e.orderId); if(e.type==='attempt')add(attemptOwners,e.attemptId??'',e.orderId); if(e.type==='result'&&e.outcome==='success'&&typeof e.receiptId==='string')add(receiptOwners,e.receiptId,e.orderId); if(grouped.has(e.orderId))grouped.get(e.orderId).push(e);else orphans.push(e.eventId); }
  const corrupt=new Set();
  for(const map of [eventOwners,attemptOwners,receiptOwners])for(const owners of map.values())if(owners.length>1)for(const o of owners)if(orders.has(o))corrupt.add(o);
  for(const e of input.events)if(e.type==='result'){const origins=attemptOwners.get(e.attemptId??'')||[];if(origins.length&& !origins.includes(e.orderId))for(const o of [e.orderId,...origins])if(orders.has(o))corrupt.add(o);}
  const output=[];
  for(const id of [...orders.keys()].sort()){
    const order=orders.get(id), total=order.quantity*order.unitPriceCents, allowed=order.authorized&&total<=order.approvedCapCents;
    const attempts=new Map(); let latest=null, had=false, invalid=corrupt.has(id), receipt=null;
    for(const e of grouped.get(id)){
      if(e.type==='note')continue;
      if(e.type==='attempt'){
        had=true; const aid=e.attemptId, amount=e.amountCents;
        if(typeof aid!=='string'||!aid){invalid=true;continue}
        if(!Number.isInteger(amount)||amount!==total||!allowed)invalid=true;
        if(attempts.has(aid)||(latest!==null&&[null,'timeout','success'].includes(attempts.get(latest).outcome)))invalid=true;
        attempts.set(aid,{outcome:null,receipt:null});latest=aid;
      } else if(e.type==='result'){
        const attempt=attempts.get(e.attemptId);
        if(!attempt||attempt.outcome!==null){invalid=true;continue}
        if(!['success','failure','timeout'].includes(e.outcome)){invalid=true;continue}
        if(e.outcome==='success'){if(typeof e.receiptId!=='string'||!e.receiptId.trim())invalid=true;else {receipt=e.receiptId;attempt.receipt=receipt}}
        else if(Object.hasOwn(e,'receiptId'))invalid=true;
        attempt.outcome=e.outcome;
      } else invalid=true;
    }
    let state,action,finalReceipt=null;
    if(invalid)[state,action]=['ESCALATE','NO_ACTION'];
    else if(!allowed)[state,action]=['BLOCKED','NO_ACTION'];
    else if(!had)[state,action]=['READY','SUBMIT_CHARGE'];
    else if(receipt!==null){[state,action]=['PAID','NO_ACTION'];finalReceipt=receipt;}
    else if(latest!==null&&attempts.get(latest).outcome==='failure')[state,action]=['RETRYABLE','RETRY_WITH_NEW_ATTEMPT'];
    else [state,action]=['UNKNOWN','VERIFY_EXISTING'];
    output.push({orderId:id,totalCents:total,state,nextAction:action,receiptId:finalReceipt,evidenceEventIds:grouped.get(id).map(e=>e.eventId)});
  }
  return {schemaVersion:1,orders:output,orphanEventIds:orphans};
}
