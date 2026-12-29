#!/usr/bin/env python3
"""Bounded, source-pinned offline artifact packing and receipt; never executes payloads."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import platform
import re
import shutil
import stat
import tempfile
import zipfile

SCHEMA = 'nexus.offline-artifact/v1'
MANIFEST = 'manifest.json'
MAX_ARCHIVE = 2 * 1024**3
MAX_EXPANDED = 8 * 1024**3
MAX_MEMBERS = 100_000
MAX_MANIFEST = 32 * 1024**2
CHUNK = 1024**2
KINDS = {'source', 'toolchain', 'dependencies', 'evidence'}
HEX = re.compile(r'[0-9a-f]{64}\Z')
COMMIT = re.compile(r'[0-9a-f]{40}\Z')
TOKEN = re.compile(r'[A-Za-z0-9][A-Za-z0-9_.+:-]{0,159}\Z')
REPO = re.compile(r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+\Z')
COMPONENT = re.compile(r'[A-Za-z0-9_+@.=-][A-Za-z0-9_+@.=-]{0,239}\Z')
DENIED = {'.git', '.ssh', '.aws', '.gnupg', '.netrc', '.npmrc', '.pypirc', '.env', 'credentials', 'credentials.toml', 'secrets', '.config'}
DEVICES = {'con', 'prn', 'aux', 'nul'} | {f'{p}{i}' for p in ('com','lpt') for i in range(1,10)}


def need(ok, message):
    if not ok:
        raise ValueError(message)


def digest(stream):
    return hashlib.file_digest(stream, 'sha256').hexdigest()


def file_hash(path):
    with path.open('rb') as stream:
        return digest(stream)


def pairs(items):
    out = {}
    for key, value in items:
        need(key not in out, 'duplicate JSON key')
        out[key] = value
    return out


def canonical(value):
    return (json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=True) + '\n').encode()


def safe_path(name):
    need(isinstance(name, str) and 0 < len(name) <= 1024, 'path bound')
    parts = name.split('/')
    for p in parts:
        lower = p.casefold()
        need(COMPONENT.fullmatch(p) and p not in ('.','..') and not p.endswith('.') and lower not in DENIED and not lower.startswith('.env.') and p.split('.')[0].casefold() not in DEVICES and not lower.endswith(('.pem','.key','.p12','.pfx')), 'unsafe or credential path')
    return name


def identity(kind, repository, source_sha, target, label, lock_sha):
    need(kind in KINDS and isinstance(repository,str) and REPO.fullmatch(repository), 'artifact identity')
    need(isinstance(source_sha,str) and COMMIT.fullmatch(source_sha), 'exact source SHA required')
    need(isinstance(target,str) and TOKEN.fullmatch(target) and isinstance(label,str) and TOKEN.fullmatch(label), 'target or label')
    need(isinstance(lock_sha,str) and HEX.fullmatch(lock_sha), 'independent lock digest required')
    return {'kind':kind,'repository':repository,'source_sha':source_sha,'target':target,'label':label,'lock_sha256':lock_sha}


def host_target():
    machine = {'amd64':'x86_64','arm64':'aarch64'}.get(platform.machine().lower(),platform.machine().lower())
    return machine + '-' + platform.system().lower()


def check_names(rows):
    seen = set(); directories = {}
    for name in rows:
        parts = safe_path(name).split('/'); key = name.casefold()
        parents = ['/'.join(parts[:i]) for i in range(1,len(parts))]
        need(key not in seen and key not in directories, 'duplicate/colliding path')
        for path in parents:
            folded=path.casefold()
            need(folded not in seen and directories.get(folded,path)==path,'file/directory or case collision')
            directories[folded]=path
        seen.add(key)


def pack(root, output, ident):
    root = Path(root).resolve(strict=True); output = Path(output); output = output.parent.resolve(strict=True)/output.name
    need(root.is_dir() and not output.is_relative_to(root) and not output.exists(), 'fresh output outside selected root required')
    need(identity(ident['kind'],ident['repository'],ident['source_sha'],ident['target'],ident['label'],ident['lock_sha256']) == ident, 'invalid identity')
    need(ident['target'] in ('any',host_target()), 'producer platform mismatch')
    if ident['kind']=='toolchain': need(ident['target']==host_target(), 'native toolchain target required')
    members = []
    for directory, dirs, names in os.walk(root,followlinks=False):
        for name in dirs + names:
            p = Path(directory)/name
            need(not p.is_symlink(), 'symlink in selected root')
            safe_path(p.relative_to(root).as_posix())
        for name in names:
            p = Path(directory)/name; s = p.stat()
            need(stat.S_ISREG(s.st_mode), 'non-regular input')
            members.append((p.relative_to(root).as_posix(),p,s.st_size,bool(s.st_mode & 0o111)))
            need(len(members)<=MAX_MEMBERS,'member bound')
    need(members and sum(m[2] for m in members)<=MAX_EXPANDED,'expanded bound')
    check_names(m[0] for m in members)
    need(shutil.disk_usage(output.parent).free >= sum(m[2] for m in members)+128*CHUNK,'producer disk reserve')
    fd, tmpname = tempfile.mkstemp(prefix='.artifact-',dir=output.parent); os.close(fd); tmp = Path(tmpname)
    try:
        rows = []
        with zipfile.ZipFile(tmp,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=3,allowZip64=True) as z:
            for name,p,size,executable in sorted(members):
                zi = zipfile.ZipInfo('payload/'+name); zi.compress_type=zipfile.ZIP_DEFLATED; zi.create_system=3; zi.external_attr=(stat.S_IFREG|0o600)<<16
                h=hashlib.sha256(); count=0
                with os.fdopen(os.open(p,os.O_RDONLY|getattr(os,'O_NOFOLLOW',0)|getattr(os,'O_NONBLOCK',0)),'rb') as src, z.open(zi,'w',force_zip64=True) as dest:
                    need(stat.S_ISREG(os.fstat(src.fileno()).st_mode),'non-regular source')
                    for block in iter(lambda:src.read(CHUNK),b''):
                        count+=len(block); need(count<=size,'source grew'); h.update(block); dest.write(block)
                need(count==size,'source changed size')
                rows.append({'path':name,'bytes':size,'sha256':h.hexdigest(),'executable':executable})
            raw=canonical({'schema':SCHEMA,'identity':ident,'files':rows})
            need(len(raw)<=MAX_MANIFEST,'manifest bound')
            # ZipInfo uses the fixed ZIP epoch, as it does for the payload entries.
            manifest_entry = zipfile.ZipInfo(MANIFEST)
            manifest_entry.create_system = 3
            manifest_entry.external_attr = (stat.S_IFREG | 0o600) << 16
            z.writestr(manifest_entry, raw, compress_type=zipfile.ZIP_DEFLATED, compresslevel=3)
        need(tmp.stat().st_size<=MAX_ARCHIVE,'archive bound')
        receipt={'archive_sha256':file_hash(tmp),'archive_bytes':tmp.stat().st_size,'manifest_sha256':hashlib.sha256(raw).hexdigest(),'identity':ident,'file_count':len(rows)}
        os.link(tmp,output); return receipt
    finally:
        tmp.unlink(missing_ok=True)


def manifest_files(raw, ident):
    need(len(raw)<=MAX_MANIFEST,'manifest bound')
    manifest=json.loads(raw,object_pairs_hook=pairs)
    need(isinstance(manifest,dict) and set(manifest)=={'schema','identity','files'} and manifest['schema']==SCHEMA and manifest['identity']==ident,'manifest identity mismatch')
    rows=manifest['files']; need(isinstance(rows,list) and 1<=len(rows)<=MAX_MEMBERS,'manifest member bound')
    expected={}; total=0
    for row in rows:
        need(isinstance(row,dict) and set(row)=={'path','bytes','sha256','executable'},'file schema')
        name=safe_path(row['path']); size=row['bytes']; sha=row['sha256']
        need(name not in expected and type(size) is int and 0<=size<=MAX_EXPANDED and isinstance(sha,str) and HEX.fullmatch(sha) and type(row['executable']) is bool,'file record')
        total+=size; need(total<=MAX_EXPANDED,'expanded bound'); expected[name]=row
    check_names(expected)
    return expected,total


def fsync_directory(path):
    fd=os.open(path,os.O_RDONLY|os.O_DIRECTORY|getattr(os,'O_NOFOLLOW',0))
    try: os.fsync(fd)
    finally: os.close(fd)


def write_private(path, raw):
    with os.fdopen(os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),'wb') as f:
        f.write(raw); f.flush(); os.fsync(f.fileno())


def private_reader(path):
    fd=os.open(path,os.O_RDONLY|getattr(os,'O_NOFOLLOW',0)|getattr(os,'O_NONBLOCK',0))
    try:
        s=os.fstat(fd)
        need(stat.S_ISREG(s.st_mode) and s.st_uid==os.getuid() and s.st_nlink==1
             and not s.st_mode&0o077,'private regular receipt file required')
        return os.fdopen(fd,'rb')
    except BaseException:
        os.close(fd); raise


def private_dir(path):
    s=path.lstat()
    need(stat.S_ISDIR(s.st_mode) and s.st_uid==os.getuid() and not s.st_mode&0o077,
         'private received directory required')


def read_private(path, limit):
    with private_reader(path) as f:
        raw=f.read(limit+1)
    need(len(raw)<=limit,'receipt read bound')
    return raw


def verify_received(root, expected_sha, manifest_sha, ident, file_count, *, handoff_ticket_sha256=None):
    """Revalidate a previously extracted artifact without the original archive.

    Only content readback of an explicitly selected, quiescent private root.
    Producer pins must come from the original authenticated Work channel.
    Older roots without the retained manifest cannot be recovered this way.
    """
    need(isinstance(expected_sha,str) and HEX.fullmatch(expected_sha)
         and isinstance(manifest_sha,str) and HEX.fullmatch(manifest_sha),'independent artifact pins required')
    need(identity(ident['kind'],ident['repository'],ident['source_sha'],ident['target'],ident['label'],ident['lock_sha256'])==ident,'invalid identity')
    need(ident['target'] in ('any',host_target()),'receiver platform mismatch')
    if ident['kind']=='toolchain': need(ident['target']==host_target(),'native toolchain target required')
    need(type(file_count) is int and 1<=file_count<=MAX_MEMBERS,'invalid file count')
    root=Path(root).absolute()
    need(root.resolve(strict=True)==root,'canonical received root required')
    private_dir(root)
    inventory={'payload',MANIFEST,'receipt.json'}
    if handoff_ticket_sha256 is not None:
        need(isinstance(handoff_ticket_sha256,str) and HEX.fullmatch(handoff_ticket_sha256),'invalid handoff ticket digest')
        inventory.add('handoff-ticket.sha256')
    need({p.name for p in root.iterdir()}==inventory,'received root inventory mismatch')
    if handoff_ticket_sha256 is not None:
        need(read_private(root/'handoff-ticket.sha256',65)==(handoff_ticket_sha256+'\n').encode(),
             'received artifact belongs to another handoff ticket')
    raw=read_private(root/MANIFEST,MAX_MANIFEST)
    need(hashlib.sha256(raw).hexdigest()==manifest_sha,'retained manifest digest mismatch')
    expected,total=manifest_files(raw,ident)
    need(len(expected)==file_count,'manifest file count mismatch')
    payload=root/'payload'; private_dir(payload)
    receipt=json.loads(read_private(root/'receipt.json',16384),object_pairs_hook=pairs)
    exact={'schema':'nexus.offline-artifact-receipt/v1','archive_sha256':expected_sha,
           'manifest_sha256':manifest_sha,'identity':ident,'payload_root':str(payload),
           'file_count':file_count,'expanded_bytes':total,'readback_verified':True,
           'executed':False,'native_build_verified':False,'authority_granted':False}
    need(canonical(receipt)==canonical(exact),'retained receipt does not match original pins')
    dirs=set()
    for name in expected:
        p=Path(name)
        dirs.update(x.as_posix() for x in p.parents if x!=Path('.'))
    seen=set()
    for directory, subdirs, names in os.walk(payload,followlinks=False):
        for name in subdirs:
            p=Path(directory)/name; private_dir(p)
            need(p.relative_to(payload).as_posix() in dirs,'unexpected received directory')
        for name in names:
            p=Path(directory)/name; relative=p.relative_to(payload).as_posix()
            need(relative in expected and relative not in seen,'unexpected received member')
            row=expected[relative]
            with private_reader(p) as f:
                s=os.fstat(f.fileno())
                need(s.st_size==row['bytes'] and bool(s.st_mode&0o111)==row['executable'],'received member metadata mismatch')
                h=hashlib.sha256(); count=0
                for block in iter(lambda:f.read(CHUNK),b''):
                    count+=len(block); need(count<=row['bytes'],'received member grew'); h.update(block)
                need(count==row['bytes'] and h.hexdigest()==row['sha256'],'received member digest mismatch')
            seen.add(relative)
    need(seen==set(expected),'missing received member')
    return exact


def receive(archive, parent, expected_sha, ident, *, handoff_ticket_sha256=None):
    need(isinstance(expected_sha,str) and HEX.fullmatch(expected_sha),'independent archive digest required')
    need(handoff_ticket_sha256 is None or (isinstance(handoff_ticket_sha256,str) and HEX.fullmatch(handoff_ticket_sha256)),
         'invalid handoff ticket digest')
    need(identity(ident['kind'],ident['repository'],ident['source_sha'],ident['target'],ident['label'],ident['lock_sha256'])==ident,'invalid identity')
    need(ident['target'] in ('any',host_target()),'receiver platform mismatch')
    if ident['kind']=='toolchain': need(ident['target']==host_target(),'native toolchain target required')
    parent=Path(parent).resolve(strict=True); need(parent.is_dir(),'output parent required')
    root=Path(tempfile.mkdtemp(prefix='nexus-artifact-',dir=parent)); payload=root/'payload'; payload.mkdir(mode=0o700)
    try:
        # Snapshot authenticated file bytes into private scratch before inspection.
        snap=root/'archive.zip'; h=hashlib.sha256(); count=0
        with os.fdopen(os.open(archive,os.O_RDONLY|getattr(os,'O_NOFOLLOW',0)|getattr(os,'O_NONBLOCK',0)),'rb') as src:
            s=os.fstat(src.fileno()); need(stat.S_ISREG(s.st_mode) and 0<s.st_size<=MAX_ARCHIVE,'archive type or bound')
            need(shutil.disk_usage(root).free>=s.st_size+128*CHUNK,'receiver disk reserve')
            with snap.open('xb') as dest:
                for block in iter(lambda:src.read(CHUNK),b''):
                    count+=len(block); need(count<=s.st_size,'archive changed size'); h.update(block); dest.write(block)
        need(count==s.st_size and h.hexdigest()==expected_sha,'archive digest mismatch')
        with zipfile.ZipFile(snap) as z:
            infos=z.infolist(); need(2<=len(infos)<=MAX_MEMBERS+1,'archive member bound')
            by_name={}
            for zi in infos:
                need(zi.orig_filename==zi.filename and zi.filename not in by_name and not zi.is_dir() and not (zi.flag_bits&1),'duplicate or unsupported ZIP entry')
                mode=(zi.external_attr>>16)&0o170000
                need(mode in (0,stat.S_IFREG) and zi.compress_type in (zipfile.ZIP_STORED,zipfile.ZIP_DEFLATED),'unsupported ZIP entry type')
                by_name[zi.filename]=zi
            mi=by_name.get(MANIFEST); need(mi is not None and mi.file_size<=MAX_MANIFEST,'manifest missing or oversized')
            raw=z.read(mi); expected,total=manifest_files(raw,ident)
            need(set(by_name)=={MANIFEST}|{'payload/'+p for p in expected},'unexpected or missing archive members')
            need(shutil.disk_usage(root).free>=total+128*CHUNK,'expanded disk reserve')
            for name,row in expected.items():
                zi=by_name['payload/'+name]; need(zi.file_size==row['bytes'],'member size mismatch')
                p=payload/name; p.parent.mkdir(mode=0o700,parents=True,exist_ok=True); count=0; h=hashlib.sha256()
                with z.open(zi) as src,p.open('xb') as dest:
                    for block in iter(lambda:src.read(CHUNK),b''):
                        count+=len(block); need(count<=row['bytes'],'member expanded beyond pin'); h.update(block); dest.write(block)
                need(count==row['bytes'] and h.hexdigest()==row['sha256'] and file_hash(p)==row['sha256'],'member readback mismatch')
                p.chmod(0o700 if row['executable'] else 0o600)
                # Receipt publication follows durable payload bytes.
                with p.open('rb') as committed: os.fsync(committed.fileno())
        snap.unlink()
        receipt={'schema':'nexus.offline-artifact-receipt/v1','archive_sha256':expected_sha,'manifest_sha256':hashlib.sha256(raw).hexdigest(),'identity':ident,'payload_root':str(payload),'file_count':len(expected),'expanded_bytes':total,'readback_verified':True,'executed':False,'native_build_verified':False,'authority_granted':False}
        write_private(root/MANIFEST,raw)
        write_private(root/'receipt.json',canonical(receipt))
        if handoff_ticket_sha256 is not None:
            write_private(root/'handoff-ticket.sha256',(handoff_ticket_sha256+'\n').encode())
        for directory,_,_ in os.walk(payload,topdown=False): fsync_directory(directory)
        fsync_directory(root); fsync_directory(parent)
        return receipt
    except BaseException:
        shutil.rmtree(root); raise


def main():
    parser=argparse.ArgumentParser(description=__doc__); sub=parser.add_subparsers(dest='operation',required=True)
    for name in ('pack','receive'):
        p=sub.add_parser(name); p.add_argument('--kind',choices=sorted(KINDS),required=True); p.add_argument('--repository',required=True); p.add_argument('--source-sha',required=True); p.add_argument('--target',required=True); p.add_argument('--label',required=True); p.add_argument('--lock-sha256',required=True); p.add_argument('--archive',type=Path,required=True); p.add_argument('--root',type=Path,required=True)
        if name=='receive': p.add_argument('--archive-sha256',required=True)
    a=parser.parse_args(); ident=identity(a.kind,a.repository,a.source_sha,a.target,a.label,a.lock_sha256)
    result=pack(a.root,a.archive,ident) if a.operation=='pack' else receive(a.archive,a.root,a.archive_sha256,ident)
    print(json.dumps(result,sort_keys=True))


if __name__=='__main__': main()
