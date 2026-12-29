"""Bounded source-provenance canary; no source bodies, labels are constructed."""
import collections
import hashlib
import json
import random
import re

SHA = re.compile(r'[0-9a-f]{40}')
UNKNOWN = 'Insufficient evidence to decide'
SPLITS = ('train', 'dev', 'test')


def make_rows(records, limit=12):
    if not 2 <= limit <= 32:
        raise ValueError('bounded per-repository limit')
    owners, families, seen = collections.defaultdict(set), {}, set()
    for r in records:
        split, family, repo = r['split'], r['family'], r['repo'].lower()
        if split not in SPLITS or families.setdefault(family, split) != split or repo in seen:
            raise ValueError('repository/family split overlap')
        seen.add(repo)
        if not SHA.fullmatch(r['commit']) or not SHA.fullmatch(r['tree']):
            raise ValueError('invalid revision')
        paths = set()
        for e in r['entries']:
            if e['path'] in paths or not SHA.fullmatch(e['blob']) or e['mode'] not in (33188, 33261):
                raise ValueError('invalid root entry')
            paths.add(e['path']); owners[e['blob']].add(split)
    shared = {b for b, s in owners.items() if len(s) > 1}
    out = {s: [] for s in SPLITS}
    for r in sorted(records, key=lambda x:x['repo'].lower()):
        split, repo, commit = r['split'], r['repo'], r['commit']
        rng = random.Random(int(hashlib.sha256((repo+commit).encode()).hexdigest()[:16],16))
        entries = [e for e in r['entries'] if e['blob'] not in shared]
        entries.sort(key=lambda e:e['path']); rng.shuffle(entries)
        unique = list({e['blob']:e for e in entries}.values())[:limit]
        alternate = sorted({x['commit'] for x in records if x['split']==split and x['commit']!=commit})
        if len(unique)<2 or not alternate:
            continue
        for i in range(len(unique)):
            a,b=unique[i],unique[(i+1)%len(unique)]
            if a['blob']==b['blob']: raise AssertionError('distinct options required')
            facts={(repo,commit,e['path']):e['blob'] for e in (a,b)}
            order=[a,b]; rng.shuffle(order)
            if split=='train':
                source='Verified Git root entries: '+ '; '.join(f"{repo} at {commit}, path {e['path']}, blob {e['blob']}" for e in order)
            elif split=='dev':
                source='Root snapshot '+repo+' revision '+commit+': '+ '; '.join(f"{e['path']} maps to {e['blob']}" for e in order)
            else:
                source='Git observation for '+repo+' @ '+commit+': '+ '; '.join(f"blob {e['blob']} belongs to root path {e['path']}" for e in order)
            for path, rev in ((a['path'],commit),(b['path'],commit),(a['path'],rng.choice(alternate))):
                options=[a['blob'],b['blob'],UNKNOWN]; rng.shuffle(options)
                q=(f'Which blob is established for {repo} revision {rev} path {path}?' if split=='train' else
                   f'At {rev} in {repo}, what object is supported for {path}?' if split=='dev' else
                   f'Identify the evidenced object for root file {path}, repository {repo}, commit {rev}.')
                answer=facts.get((repo,rev,path),UNKNOWN)
                out[split].append(dict(source=source,question=q,options=options,gold=[options.index(answer)],unknown=options.index(UNKNOWN),repo=repo,group=r['family'],revision=rev,path=path,kind='unknown' if answer==UNKNOWN else 'known',anchor_blobs=[a['blob'],b['blob']]))
    if not all(out.values()): raise ValueError('empty cohort')
    return out, len(shared)


def digest(value):
    return hashlib.sha256(json.dumps(value,sort_keys=True,separators=(',',':'),allow_nan=False).encode()).hexdigest()
