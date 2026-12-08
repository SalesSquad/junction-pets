#!/usr/bin/env python3
"""Source-derived package field identity training and held-out development groups.
Synthetic withdrawal/conflict controls are construction labels, not human gold.
"""
import hashlib,json,random
from pathlib import Path
SEED='butler-entity-v2-20261208'
PIN='7eb7bad585a4f7da67dcc1d5f32f8ceee765ab257d29e13b9ab9715c64c444e9'
OPTIONS=['Source-bound field present','Source-bound field unknown','Conflict across the same entity field']
def sha(v):return hashlib.sha256(v.encode() if isinstance(v,str) else v).hexdigest()
def order(seed,items):
 x=list(items);random.Random(int(sha(seed)[:16],16)).shuffle(x);return x
def source(records):return '\n\n'.join(f"Entity: {x['entity']}\nField: {x['field']}\nValue: {x['value']}" for x in records)
def project(pkg,key):
 return {'entity':pkg['name'],'field':key,'value':pkg['fields'][key],'sourceId':pkg['name']+'@'+pkg['version'],
 'sourcePin':pkg['manifestSha256'],'origin':'source-derived-literal'}
def scope(records,entity,field):
 xs={r['value'] for r in records if r['entity']==entity and r['field']==field}
 return 'unknown' if not xs else 'present' if len(xs)==1 else 'conflict'
raw=Path('publisher-manifests.json').read_bytes()
if sha(raw)!=PIN:raise ValueError('publisher manifest pin')
pkgs=json.loads(raw)['records'];part={'train':[],'development':[]}
for r in pkgs:part['development' if int(sha(SEED+r['family'])[:8],16)%5==0 else 'train'].append(r)
if len(part['train'])<16 or len(part['development'])<4:raise ValueError('insufficient source groups')
if {r['family'] for r in part['train']}&{r['family'] for r in part['development']}:raise ValueError('source group overlap')
out={};audit={}
for split,pool in part.items():
 rows=[];groups=set()
 for pkg in pool:
  entity=pkg['name'];family=pkg['family']
  for field in sorted(pkg['fields']):
   alternatives=order(SEED+entity+field,[x for x in pool if x['name']!=entity and field in x['fields']])
   if len(alternatives)<2:continue
   other=next((x for x in alternatives if x['fields'][field]!=pkg['fields'][field]),None)
   if other is None:continue
   decoy=next((x for x in alternatives if x['name']!=other['name']),None)
   if decoy is None:continue
   otherField=next(x for x in sorted(pkg['fields']) if x!=field)
   actual=project(pkg,field);d=project(other,field);d2=project(decoy,field);ownOther=project(pkg,otherField)
   counter={**d,'entity':entity,'origin':'synthetic-counterfactual-from-distinct-publisher-value'}
   cases={'present':[actual,d,ownOther],'unknown':[d,d2,ownOther],'conflict':[actual,counter,ownOther]}
   for locale in ('en','fi'):
    pair=entity+'-'+field+'-'+locale
    options=order(SEED+pair,OPTIONS)
    q=f'For entity {entity}, determine the state of source field {field}.' if locale=='en' else f'Mikä on lähdekentän {field} tila kohteelle {entity}?'
    for state,rs in cases.items():
     recs=order(SEED+pair+state,rs)
     if scope(recs,entity,field)!=state:raise ValueError('construction state mismatch')
     label=OPTIONS[['present','unknown','conflict'].index(state)]
     rows.append({'id':pair+'-'+state,'family':family,'locale':locale,'entity':entity,'field':field,'question':q,'records':recs,
       'source':source(recs),'options':options,'gold':[options.index(label)],'unknown':options.index(OPTIONS[1]),
       'labelKind':'source-derived-present' if state=='present' else 'synthetic-matched-control','state':state})
     groups.add(family)
 out[split]=rows;audit[split]={'rows':len(rows),'families':len(groups),'stateCounts':{s:sum(r['state']==s for r in rows) for s in ('present','unknown','conflict')},'groups':sorted(groups),'digest':sha(json.dumps(rows,ensure_ascii=False,sort_keys=True,separators=(',',':')))}
if audit['train']['families']<16 or audit['development']['families']<4 or audit['train']['rows']<250 or audit['development']['rows']<80:raise ValueError('training floor')
Path('training-groups.json').write_text(json.dumps(out,ensure_ascii=False,sort_keys=True,separators=(',',':'))+'\n')
Path('training-group-receipt.json').write_text(json.dumps({'schema':'butler.typed-entity-training-groups/v1','sourcePin':PIN,'seed':SEED,'partition':audit,'sourceDerivedPresent':sum(r['labelKind']=='source-derived-present' for rs in out.values() for r in rs),'syntheticControls':sum(r['labelKind']=='synthetic-matched-control' for rs in out.values() for r in rs),'humanGold':False,'productionEligible':False,'fitStarted':False},indent=2,sort_keys=True)+'\n')
print(json.dumps(audit,indent=2));print('training packet',sha(Path('training-groups.json').read_bytes()))
