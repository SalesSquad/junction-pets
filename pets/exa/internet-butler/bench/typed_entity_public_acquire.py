#!/usr/bin/env python3
"""Acquire only public publisher package manifest/license evidence; no package code execution."""
import base64, concurrent.futures, hashlib, io, json, re, tarfile, urllib.parse, urllib.request
from pathlib import Path
SPECS={
  "react": "19.1.0",
  "vue": "3.5.13",
  "svelte": "5.28.2",
  "vite": "6.3.5",
  "rollup": "4.40.1",
  "prettier": "3.5.3",
  "axios": "1.9.0",
  "zod": "3.24.4",
  "lodash": "4.17.21",
  "date-fns": "4.1.0",
  "dayjs": "1.11.13",
  "leaflet": "1.9.4",
  "postcss": "8.5.3",
  "tailwindcss": "4.1.5",
  "remotion": "4.0.300",
  "lit": "3.3.0",
  "rxjs": "7.8.2",
  "redux": "5.0.1",
  "immer": "10.1.1",
  "zustand": "5.0.3",
  "nanoid": "5.1.5",
  "papaparse": "5.5.2",
  "marked": "15.0.8",
  "markdown-it": "14.1.0",
  "fflate": "0.8.2",
  "pako": "2.1.0",
  "decimal.js": "10.5.0",
  "big.js": "6.2.2",
  "chalk": "5.4.1",
  "commander": "13.1.0",
  "yargs": "17.7.2",
  "kleur": "4.1.5",
  "uuid": "11.1.0",
  "slugify": "1.6.6",
  "i18next": "25.0.1",
  "luxon": "3.6.1",
  "ramda": "0.30.1",
  "immutable": "5.1.1",
  "clsx": "2.1.1"
}
ALLOWED={'MIT','BSD-2-Clause','BSD-3-Clause','Apache-2.0','ISC'}
def sha(b):return hashlib.sha256(b).hexdigest()
def fetch(url,limit):
 u=urllib.parse.urlparse(url)
 if u.scheme!='https' or u.hostname!='registry.npmjs.org':raise ValueError('source host')
 with urllib.request.urlopen(url,timeout=25) as f:
  final=urllib.parse.urlparse(f.geturl())
  if final.scheme!='https' or final.hostname!='registry.npmjs.org':raise ValueError('redirect scope')
  b=f.read(limit+1)
 if len(b)>limit:raise ValueError('bounded source size')
 return b
def repo(x):
 if isinstance(x,dict):x=x.get('url')
 if not isinstance(x,str):raise ValueError('repository metadata')
 m=re.search(r'github\.com[:/]([\w.-]+)/([\w.-]+?)(?:\.git)?(?:/|#|$)',x,re.I)
 if not m:raise ValueError('repository identity')
 return '/'.join(x.lower() for x in m.groups())
def rights(spdx,text):
 if spdx=='MIT':return 'Permission is hereby granted, free of charge' in text
 if spdx.startswith('BSD-'):return 'Redistribution and use in source and binary forms' in text and 'THIS SOFTWARE IS PROVIDED' in text
 if spdx=='Apache-2.0':return 'Apache License' in text and 'Version 2.0' in text
 if spdx=='ISC':return 'Permission to use, copy, modify, and/or distribute' in text
 return False
def acquire(pair):
 name,version=pair
 try:
  metadata=fetch('https://registry.npmjs.org/'+urllib.parse.quote(name,safe='')+'/'+version,2*1024*1024)
  m=json.loads(metadata)
  if m.get('name')!=name or m.get('version')!=version:raise ValueError('publisher identity')
  dist=m['dist']; integrity=dist.get('integrity','')
  if not integrity.startswith('sha512-'):raise ValueError('missing sha512')
  tgz=fetch(dist['tarball'],5*1024*1024)
  if 'sha512-'+base64.b64encode(hashlib.sha512(tgz).digest()).decode()!=integrity:raise ValueError('tarball integrity')
  with tarfile.open(fileobj=io.BytesIO(tgz),mode='r:gz') as t:
   members=[i for i in t.getmembers() if i.isfile() and i.name.lower() in {'package/package.json','package/license','package/license.md','package/license.txt','package/licence','package/licence.md'}]
   p=next((i for i in members if i.name=='package/package.json'),None)
   if p is None or p.size>256*1024:raise ValueError('manifest missing/size')
   raw=t.extractfile(p).read()
   licenses=[i for i in members if i!=p and 0<i.size<=256*1024]
   q=json.loads(raw)
   if q.get('name')!=name or q.get('version')!=version or q.get('license') not in ALLOWED:raise ValueError('exact manifest identity/rights')
   license_ref=None
   for candidate in licenses:
    b=t.extractfile(candidate).read()
    if rights(q['license'],b.decode('utf8','replace')):
     license_ref={'path':candidate.name,'sha256':sha(b),'bytes':len(b)}
     break
   if license_ref is None:raise ValueError('license bytes do not verify')
  family=repo(q.get('repository',m.get('repository')))
  if any(x in family for x in ('cldr','vega','chartjs','d3-')):raise ValueError('holdout source family')
  fields={k:q[k] for k in ('version','description','license','type','main','module','homepage') if isinstance(q.get(k),str) and 0<len(q[k])<=160 and not any(c in q[k] for c in '\r\n')}
  # Keep exact small literal fields only; no executable source.
  if len(fields)<3:raise ValueError('insufficient literal fields')
  return {'name':name,'version':version,'family':family,'registryMetadataSha256':sha(metadata),'tarballUrl':dist['tarball'],'tarballIntegrity':integrity,'tarballSha256':sha(tgz),'tarballBytes':len(tgz),'manifestPath':'package/package.json','manifestSha256':sha(raw),'manifestBytes':len(raw),'license':q['license'],'licenseSource':license_ref,'fields':fields},None
 except Exception as e:
  return None,{'name':name,'version':version,'reason':type(e).__name__+': '+str(e)[:120]}
with concurrent.futures.ThreadPoolExecutor(max_workers=5) as pool:
 results=list(pool.map(acquire,SPECS.items()))
records=[];fail=[];groups=set()
for record,err in results:
 if err:fail.append(err);continue
 if record['family'] in groups:
  fail.append({'name':record['name'],'version':record['version'],'reason':'duplicate source family'});continue
 groups.add(record['family']);records.append(record)
Path('publisher-manifests.json').write_text(json.dumps({'schema':'butler.public-package-source-manifests/v1','records':records,'excluded':fail},sort_keys=True,indent=2,ensure_ascii=False)+'\n')
print('admitted',len(records),'excluded',len(fail))
print('admitted families',[(x['name'],x['family'],x['license']) for x in records])
print('excluded',fail)
