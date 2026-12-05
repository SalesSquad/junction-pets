"""Independent implementation of the strict serialization and suite budget boundary."""
import hashlib,json
class HarnessError(ValueError): pass
def strict_json(raw):
 def pairs(items):
  d={}
  for k,v in items:
   if k in d: raise HarnessError('duplicate_json_key')
   d[k]=v
  return d
 def constant(_): raise HarnessError('nonfinite_json')
 try: return json.loads(raw,object_pairs_hook=pairs,parse_constant=constant)
 except HarnessError: raise
 except Exception: raise HarnessError('invalid_json') from None
def canonical(value): return json.dumps(value,ensure_ascii=False,sort_keys=True,separators=(',',':'),allow_nan=False).encode()
def sha(raw): return hashlib.sha256(raw).hexdigest()
def validate_suite(suite,validate_request):
 if not isinstance(suite,dict) or set(suite)!={'schema','evidenceMode','source','cases'} or suite['schema']!='lens.learning-evaluation-suite/v1' or suite['evidenceMode']!='SYNTHETIC': raise HarnessError('invalid_suite')
 s=suite['source']
 if not isinstance(s,dict) or set(s)!={'baseCommit','files'} or not isinstance(s['baseCommit'],str) or len(s['baseCommit'])!=40 or any(c not in '0123456789abcdef' for c in s['baseCommit']): raise HarnessError('invalid_suite_source')
 if not isinstance(s['files'],(dict,list)) or not s['files']: raise HarnessError('missing_suite_source_files')
 cases=suite['cases']
 if not isinstance(cases,list) or not 1<=len(cases)<=8: raise HarnessError('case_budget')
 ids=set()
 for c in cases:
  if not isinstance(c,dict) or set(c)!={'id','request','expected','domain'} or not isinstance(c['id'],str) or not c['id'] or len(c['id'])>64 or c['id'] in ids: raise HarnessError('invalid_case')
  ids.add(c['id']); r=c['request']; validate_request(r)
  if r.get('source_sha256')!=sha(r['input'].encode()): raise HarnessError('case_source_hash_mismatch')
  if len(r['questions'])>3: raise HarnessError('case_question_budget')
  expected=c['expected']
  if not isinstance(expected,dict) or set(expected)!={q['name'] for q in r['questions']}: raise HarnessError('expected_question_mismatch')
  for q in r['questions']:
   values=expected[q['name']]; opts={x['value'] for x in q['choices']}
   if not isinstance(values,list) or not values or any(not isinstance(v,str) or v not in opts for v in values) or len(set(values))!=len(values): raise HarnessError('invalid_expected_choice')
 return suite
