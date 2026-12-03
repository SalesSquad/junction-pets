import re
PROVIDERS={'anthropic','openai'}
MODELS={'anthropic':'claude-haiku-4-5-20251001','openai':'gpt-5-mini'}
def validate_options(provider,model,source_commit,execute=False):
    if provider not in PROVIDERS: raise ValueError('INVALID_PROVIDER')
    if model != MODELS[provider]: raise ValueError('INVALID_MODEL')
    if not isinstance(source_commit,str) or not re.fullmatch(r'[a-f0-9]{40}',source_commit): raise ValueError('INVALID_SOURCE_COMMIT')
    if not isinstance(execute,bool): raise ValueError('INVALID_EXECUTE')
    return True
def make_request(provider,model):
    validate_options(provider,model,'0'*40)
    prompt='Reply with exactly: JUNCTION_PROVIDER_PILOT_OK'
    return {'model':model,'max_tokens':32,'messages':[{'role':'user','content':prompt}]} if provider=='anthropic' else {'model':model,'max_output_tokens':32,'input':prompt}
def dry_run(provider,model,source_commit):
    validate_options(provider,model,source_commit)
    return {'ok':True,'mode':'dry-run','provider':provider,'model':model,'sourceCommit':source_commit,'externalEffects':False,'request':make_request(provider,model)}
