"""Independent reconstruction: conservative, offline freight quotation planner."""
import copy, hashlib, json

def _int(v,lo=0,hi=2**53-1):
    if type(v) is not int or not lo<=v<=hi: raise ValueError('integer outside accepted range')
def validate(s):
    if not isinstance(s,dict) or set(s)!={'format','now','level','requests','drivers'} or s['format']!='spread-offline-mapping-v1':raise ValueError('explicit mapping required')
    _int(s['now'],0,20000);_int(s['level'],1,8)
    if not isinstance(s['requests'],list) or not isinstance(s['drivers'],list) or len(s['requests'])>1000 or len(s['drivers'])>1000:raise ValueError('bounded arrays required')
    for r in s['requests']:
        if set(r)!={'id','respondBy','referenceFeeCents','options','legs','note','status','revision'}:raise ValueError('unexpected or missing schema fields')
        if r['status'] not in ('pending','cancelled') or not isinstance(r['note'],str):raise ValueError('invalid request')
        _int(r['respondBy'],0,20000);_int(r['referenceFeeCents'],1);_int(r['revision'])
    return copy.deepcopy(s)
def ceildiv(a,b):return (a+b-1)//b
def recommend(snapshot):
    s=validate(snapshot); rows=[]
    for r in sorted(s['requests'],key=lambda x:(x['respondBy'],x['id'])):
        row={'requestId':r['id'],'revision':r['revision'],'decision':'ABSTAIN','reasons':[],'alternatives':[]};rows.append(row)
        if r['status']=='cancelled' or s['now']>=r['respondBy']:row['reasons']=['Cancelled or response deadline reached'];continue
        if r['note'].strip():row['reasons']=['Unparsed dealer note: manual verification required'];continue
        for name,opt in (list(r['options'].items())[:1] if s['level']<=3 else sorted(r['options'].items())):
            for high in (False,True):
                eligible=[d for d in s['drivers'] if (not any(x['premium'] for x in r['legs']) or d['rating100']>=480 and d['completedGigs']>=50) and (not any(x['manualGearbox'] for x in r['legs']) or d['manualLicence'])]
                if not eligible:row['reasons'].append('No eligible driver evidence');continue
                d=min(eligible,key=lambda x:(x['availableAt'],-x['reliabilityBps'],x['id'])); t=max(s['now']+60,d['availableAt']);stops=[];bad=None
                for i,leg in enumerate(r['legs']):
                    if leg['releasedAt'] is None:bad='Payment/readiness release unknown';break
                    if leg['snow']:bad='Snow/tyre truth unresolved';break
                    p,q=leg['pickup'],leg['delivery'];t=max(t,p['window'][0],p['open'][0],leg['releasedAt'])+30*leg['needsPlates']
                    if t>min(p['window'][1],p['open'][1]):bad='Pickup window/release infeasible';break
                    charge=leg['electric'] and leg['chargePercent']<30 and leg['km']>200;stops.append({'leg':i,'kind':'pickup','at':t,'withPlates':leg['needsPlates'],'withCharging':charge})
                    t+=ceildiv(leg['roadMinutes']*120,100)+40*charge;t=max(t,q['window'][0],q['open'][0])
                    if t+60>min(opt['deadline'],q['window'][1]+30*q['private'],q['open'][1]):bad='Delivery deadline lacks 60-minute reserve';break
                    stops.append({'leg':i,'kind':'delivery','at':t})
                if bad:row['reasons'].append(bad);continue
                fee=ceildiv(r['referenceFeeCents']*((150 if s['level']>=7 else 110) if high else 80),100); schedule=[{'at':s['now'],'feeCents':fee}]
                if s['level']>1:schedule.append({'at':s['now']+30,'feeCents':ceildiv(fee*110,100)})
                score=max(0,10000-len(r['legs'])*(10000-(d['reliabilityBps']-(100 if high else 1400)-(200 if s['level']>=7 else 0)-(100 if len(r['legs'])==2 else 0))))
                price=opt['listPriceCents'] if s['level']<=3 else ceildiv(opt['listPriceCents']*(120 if s['level']>=7 else 96),100);margin=price-max(x['feeCents'] for x in schedule)-ceildiv(price,10)
                row['alternatives'].append({'option':name,'highFee':high,'priceCents':price,'reservedMarginCents':margin,'driverId':d['id'],'finishAt':t,'feeCents':fee,'lowerSafetyBps':score,'stops':stops,'schedule':schedule})
        safe=[x for x in row['alternatives'] if x['lowerSafetyBps']>=9000 and x['reservedMarginCents']>0]
        if safe:row['decision']='QUOTE';row['recommendation']=max(safe,key=lambda x:(x['reservedMarginCents'],x['lowerSafetyBps']))
        else:row['reasons'].append('No positive-margin plan at >=90% synthetic lower safety score')
        row['reasons']=sorted(set(row['reasons']));row['idempotencyKey']=hashlib.sha256(json.dumps(row,sort_keys=True).encode()).hexdigest()
    return {'rows':rows}
