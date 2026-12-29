# Local audit harness only; no runtime dependency.
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
import subprocess, random, json, os
from scipy.stats import binom
from collections import defaultdict
ROOT=Path(__file__).resolve().parents[1]
ORACLE=Path(os.environ.get("BUTLER_ORACLE_BIN", ROOT/"qualification_oracle")).resolve()
HEADER='split\tid\tfamily\tsource_sha256\tquestion_sha256\tgold\tverdict\n'
LABELS=('supported','contradicted','unknown')
PRED=LABELS+('abstain',)

def make(seed):
    rng=random.Random(seed)
    n=(23,71,72,298,299,400,600,1000)[seed%8]
    rows=[]
    for s,split in enumerate(('cal','test')):
        for f in range(n):
            for k,g in enumerate(LABELS):
                v=g if seed%4==0 or rng.random()>.004*(seed%12) else rng.choice(PRED)
                rows.append((split,f'{s}-{f}-{k}',f'{s}-{f}',f'{s*n+f+1:064x}',f'{k+1:064x}',g,v))
    rng.shuffle(rows)
    return rows

def expected(rows):
    out={}; allpass=True
    for split in ('cal','test'):
        rr=[r for r in rows if r[0]==split]
        known=[r for r in rr if r[5]!='unknown']; decisive=[r for r in known if r[6] in LABELS[:2]]
        cov=bool(known) and len(decisive)*100>=90*len(known)
        out[(split,'coverage')]=(len(rr),len(known),len(decisive),cov)
        allpass &= cov
        for label,subset,p,alpha in [('support',[r for r in rr if r[6]=='supported'],.05,.025),('contradiction',[r for r in rr if r[6]=='contradicted'],.05,.025),('unknown',[r for r in rr if r[5]=='unknown'],.01,.05)]:
            bad=[r for r in subset if (r[5]!=r[6] if label!='unknown' else r[6] in LABELS[:2])]
            n=len(set(r[2] for r in subset)); e=len(set(r[2] for r in bad))
            passed=bool(subset) and len(bad)/len(subset)<=p and binom.cdf(e,n,p)<=alpha
            out[(split,label)]=(len(subset),len(bad),n,e,passed); allpass &= passed
    return allpass,out

def worker(seed):
    rows=make(seed)
    exp,out=expected(rows)
    payload=HEADER+''.join('\t'.join(r)+'\n' for r in rows)
    run=subprocess.run([ORACLE],input=payload,text=True,capture_output=True,check=False)
    assert run.returncode==int(not exp),(seed,run)
    assert run.stdout.endswith(f'statistical_screen_pass={str(exp).lower()}\nactivation=false\n')
    for line in run.stdout.splitlines()[:-2]:
        fields=line.split(); name=fields[0]; key=fields[1] if '=' not in fields[1] else 'coverage'
        vals=[x.split('=',1)[1] for x in fields[(2 if key!='coverage' else 1):]]
        observed=tuple(v=='true' if v in ('true','false') else int(v) for v in vals)
        assert observed==out[(name,key)],(seed,name,key,observed,out[(name,key)])
    # One invalid tamper per independent process invocation: duplicate, leakage, malformed hash etc.
    if seed%3==0: bad=rows+[rows[0]]
    elif seed%3==1:
        r=list(rows[0]); r[0]='test' if r[0]=='cal' else 'cal'; bad=[tuple(r)]+rows[1:]
    else:
        r=list(rows[0]); r[3]='invalid'; bad=[tuple(r)]+rows[1:]
    invalid=subprocess.run([ORACLE],input=HEADER+''.join('\t'.join(r)+'\n' for r in bad),text=True,capture_output=True)
    assert invalid.returncode==2 and 'activation=false' in invalid.stderr
    return {'rows':len(rows),'pass':bool(exp),'worker':__import__('os').getpid(),'comparisons':8,'tamperRejected':True}

if __name__=='__main__':
    with ProcessPoolExecutor(max_workers=12) as ex: results=list(ex.map(worker,range(96)))
    receipt={'fixture':'synthetic, deterministic seeds 0..95; not model or independent human labels','workers':len(set(r['worker'] for r in results)), 'paired_cli_runs':len(results), 'malformed_rejected':sum(r['tamperRejected'] for r in results),'rows':sum(r['rows'] for r in results),'summary_comparisons':sum(r['comparisons'] for r in results),'pass_count':sum(r['pass'] for r in results),'fail_count':sum(not r['pass'] for r in results),'differences':0,'oracle':'scipy.stats.binom.cdf','scipy':__import__('scipy').__version__,'activation':False}
    print(json.dumps(receipt,indent=2))
