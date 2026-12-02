#!/usr/bin/env python3
"""Stage and verify original npm package objects for the existing Nexus artifact bridge.

Only public HTTPS npm registry tarballs with SHA-512 lock integrity are supported.
No package scripts, credentials, shared node_modules, or provider writes. Use the
verified Nexus launcher to seed a private npm cache after receiving this stage.
"""
import argparse
import base64
import hashlib
import json
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import stat
import urllib.parse
import urllib.request

MAX_LOCK = 32 * 1024**2
MAX_OBJECT = 64 * 1024**2
MAX_TOTAL = 512 * 1024**2
MAX_PACKAGES = 20000
SCHEMA = "nexus.npm-dependency-objects/v1"

def require(ok, message):
    if not ok:
        raise ValueError(message)

def read_regular(path, limit):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, "rb") as stream:
        info = os.fstat(stream.fileno())
        require(stat.S_ISREG(info.st_mode) and info.st_size <= limit, "unsafe_or_oversize_file")
        raw = stream.read(limit + 1)
        require(len(raw) <= limit and len(raw) == info.st_size, "file_size_changed")
        return raw

def unique(pairs):
    out = {}
    for key, value in pairs:
        require(key not in out, "duplicate_json_key")
        out[key] = value
    return out

def canonical(value):
    return (json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True) + "\n").encode()

def matches(values, target):
    if values is None:
        return True
    require(isinstance(values, list) and all(isinstance(v, str) and v for v in values), "invalid_platform_selector")
    positive = [v for v in values if not v.startswith("!")]
    return "!" + target not in values and (not positive or target in positive or "any" in positive)

def safe_local(path):
    return isinstance(path, str) and path and not path.startswith("/") and "\\" not in path and all(p not in ("", ".", "..") for p in path.split("/"))

def registry_url(url):
    require(isinstance(url, str) and len(url) <= 4096 and not any(c.isspace() for c in url), "invalid_resolved_url")
    parsed = urllib.parse.urlsplit(url)
    decoded = urllib.parse.unquote(parsed.path)
    require(parsed.scheme == "https" and parsed.netloc == "registry.npmjs.org"
            and not parsed.query and not parsed.fragment and decoded.endswith(".tgz")
            and "\\" not in decoded and not any(c.isspace() or ord(c) < 32 for c in decoded)
            and all(p not in (".", "..") for p in decoded.split("/")), "unsupported_registry_url")
    return url

def integrity(value):
    require(isinstance(value, str) and value.startswith("sha512-"), "sha512_integrity_required")
    try:
        raw = base64.b64decode(value[7:], validate=True)
    except (ValueError, TypeError):
        raise ValueError("invalid_sha512_integrity") from None
    require(len(raw) == 64 and value == "sha512-" + base64.b64encode(raw).decode(), "invalid_sha512_integrity")
    return raw.hex()

def plan(raw, target=("linux", "x64", "glibc")):
    require(len(raw) <= MAX_LOCK, "lock_too_large")
    lock = json.loads(raw, object_pairs_hook=unique)
    require(isinstance(lock, dict), "npm_lock_v3_required")
    packages = lock.get("packages")
    require(lock.get("lockfileVersion") == 3 and isinstance(packages, dict) and "" in packages
            and len(packages) <= MAX_PACKAGES, "npm_lock_v3_required")
    objects = {}
    for path, meta in sorted(packages.items()):
        if path == "":
            continue
        require(safe_local(path) and isinstance(meta, dict), "invalid_package_path")
        if meta.get("link") is True:
            link = meta.get("resolved")
            require(safe_local(link) and link in packages and not packages[link].get("link"), "invalid_workspace_link")
            continue
        if "node_modules" not in PurePosixPath(path).parts:
            continue
        if meta.get("inBundle") is True:
            continue
        fits = all(matches(meta.get(field), actual) for field, actual in zip(("os", "cpu", "libc"), target))
        if not fits:
            require(meta.get("optional") is True, "incompatible_required_package")
            continue
        url = registry_url(meta.get("resolved"))
        sha = integrity(meta.get("integrity"))
        row = {"file": sha + ".tgz", "sha512": sha, "integrity": meta["integrity"], "url": url}
        if sha not in objects or url < objects[sha]["url"]:
            objects[sha] = row
    return {"schema": SCHEMA, "lock_sha256": hashlib.sha256(raw).hexdigest(),
            "target": dict(zip(("os", "cpu", "libc"), target)),
            "objects": [objects[k] for k in sorted(objects)]}

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def download(row):
    # Explicit approved public origin only; honor the executor's network policy.
    with urllib.request.build_opener(NoRedirect()).open(row["url"], timeout=30) as reply:
        require(reply.status == 200 and reply.geturl() == row["url"], "unexpected_registry_response")
        raw = reply.read(MAX_OBJECT + 1)
    require(len(raw) <= MAX_OBJECT, "object_too_large")
    return raw

def check_object(raw, row):
    require(len(raw) <= MAX_OBJECT and hashlib.sha512(raw).hexdigest() == row["sha512"], "package_integrity_mismatch")

def prepare(expected, stage, donor=None, fetch=False):
    stage = Path(stage)
    if donor is not None:
        donor = Path(donor)
        require(donor.is_dir() and not donor.is_symlink(), "unsafe_donor")
    stage.mkdir(mode=0o700, parents=False, exist_ok=False)
    total = fetched = reused = 0
    try:
        for row in expected["objects"]:
            local = donor / row["file"] if donor is not None else None
            if local is not None and (local.exists() or local.is_symlink()):
                raw = read_regular(local, MAX_OBJECT)
                reused += 1
            else:
                require(fetch, "missing_verified_object:" + row["sha512"])
                raw = download(row)
                fetched += 1
            check_object(raw, row)
            total += len(raw)
            require(total <= MAX_TOTAL, "stage_too_large")
            with (stage / row["file"]).open("xb") as stream:
                stream.write(raw)
        with (stage / "index.json").open("xb") as stream:
            stream.write(canonical(expected))
    except BaseException:
        shutil.rmtree(stage)
        raise
    return {"objects": len(expected["objects"]), "fetched": fetched, "reused": reused, "bytes": total,
            "lock_sha256": expected["lock_sha256"], "stage_manifest_sha256": hashlib.sha256(canonical(expected)).hexdigest()}

def verify(expected, stage):
    stage = Path(stage)
    require(stage.is_dir() and not stage.is_symlink(), "unsafe_stage")
    require(read_regular(stage / "index.json", MAX_LOCK) == canonical(expected), "stage_manifest_mismatch")
    require({p.name for p in stage.iterdir()} == {"index.json"} | {r["file"] for r in expected["objects"]}, "unexpected_stage_contents")
    total = 0
    for row in expected["objects"]:
        raw = read_regular(stage / row["file"], MAX_OBJECT)
        check_object(raw, row)
        total += len(raw)
        require(total <= MAX_TOTAL, "stage_too_large")
    return {"objects": len(expected["objects"]), "bytes": total, "lock_sha256": expected["lock_sha256"],
            "stage_manifest_sha256": hashlib.sha256(canonical(expected)).hexdigest(),
            "files": [str((stage / r["file"]).absolute()) for r in expected["objects"]]}

def main(argv=None):
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("operation", choices=("plan", "prepare", "verify"))
    cli.add_argument("--lockfile", required=True, type=Path)
    cli.add_argument("--lock-sha256", required=True)
    cli.add_argument("--stage", type=Path)
    cli.add_argument("--donor", type=Path)
    cli.add_argument("--fetch", action="store_true", help="explicitly allow public npm registry downloads on the admitted donor")
    a = cli.parse_args(argv)
    try:
        raw = read_regular(a.lockfile, MAX_LOCK)
        require(re.fullmatch(r"[a-f0-9]{64}", a.lock_sha256) and hashlib.sha256(raw).hexdigest() == a.lock_sha256, "lock_digest_mismatch")
        expected = plan(raw)
        require(a.operation == "prepare" or not (a.fetch or a.donor), "network_only_on_prepare")
        if a.operation == "plan":
            out = expected
        else:
            require(a.stage is not None, "stage_required")
            out = prepare(expected, a.stage, a.donor, a.fetch) if a.operation == "prepare" else verify(expected, a.stage)
        print(json.dumps(out, indent=2))
        return 0
    except (ValueError, OSError, TypeError, KeyError) as exc:
        # Never echo HTTP response bodies or credentials.
        print(json.dumps({"error": str(exc) if isinstance(exc, ValueError) else type(exc).__name__}))
        return 2

if __name__ == "__main__":
    raise SystemExit(main())
