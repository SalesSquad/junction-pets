#!/usr/bin/env python3
"""Independent, portable candidates for the native/tools reconstruction lane.

This file deliberately imports no Junction implementation.  JSON-in/JSON-out
operations make the translated contracts executable on a stock Python host.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import re
import unicodedata
from urllib.parse import parse_qs

SLUG = re.compile(r"^junction-[a-z0-9]+(?:-[a-z0-9]+)*$")
MODULES = ("knowledge_os", "graphify", "dam", "repo_control")
USAGE = frozenset(("gen_ai.usage.input_tokens", "gen_ai.usage.output_tokens",
                   "gen_ai.usage.cache_read.input_tokens", "gen_ai.usage.cache_write.input_tokens",
                   "gen_ai.usage.cost", "agent.usage.input_tokens", "agent.usage.output_tokens",
                   "agent.usage.cache_read_tokens", "agent.usage.cost_usd"))


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))


def read_selection(search):
    values = parse_qs(search.lstrip("?"), keep_blank_values=True).get("pet", [])
    if not values:
        return {"kind": "default", "slug": "junction-mariadb"}
    if len(values) != 1 or len(values[0]) > 96 or not SLUG.fullmatch(values[0]):
        return {"kind": "invalid"}
    return {"kind": "explicit", "slug": values[0]}


def normalized_text(value):
    return " ".join(unicodedata.normalize("NFKC", value).casefold().split())


def splitmix64(value):
    mask = (1 << 64) - 1
    value = (value + 0x9E3779B97F4A7C15) & mask
    value = ((value ^ (value >> 30)) * 0xBF58476D1CE4E5B9) & mask
    value = ((value ^ (value >> 27)) * 0x94D049BB133111EB) & mask
    return (value ^ (value >> 31)) & mask


def rml_receipt(seed):
    entropy, mask = splitmix64(seed), (1 << 64) - 1
    klass = entropy % 17
    if klass == 0: row = ("resource_denial", "denied", 1, False, False)
    elif klass <= 3: row = ("process_exit", "recovered", 2, True, False)
    elif klass <= 6: row = ("timeout", "recovered", 2, True, False)
    elif klass <= 8: row = ("duplicate_delivery", "deduplicated", 2, True, True)
    else: row = ("none", "committed", 1, True, False)
    fault, outcome, attempts, committed, duplicate = row
    rotated = ((klass << 19) | (klass >> (64 - 19))) & mask
    fingerprint = splitmix64(seed ^ attempts ^ (int(committed) << 9) ^ (int(duplicate) << 13) ^ rotated)
    return {"kind": "scenario", "seed": seed, "fault": fault, "outcome": outcome, "attempts": attempts,
            "committed": committed, "duplicate_prevented": duplicate,
            "fingerprint": f"{fingerprint:016x}", "runtime_authorized": False}


def tournament_sample(name, episodes=None, confirm_locked=False):
    splits = {"dev": ("dev", 128500, 100, False), "cal": ("cal", 228500, 100, False),
              "locked_test": ("test", 327000, 500, True), "locked_ood": ("ood", 427000, 300, True)}
    if name not in splits: raise ValueError("UNKNOWN_FROZEN_SPLIT")
    generator, first, maximum, locked = splits[name]
    count = maximum if episodes is None else episodes
    if type(count) is not int or not 1 <= count <= maximum: raise ValueError("INVALID_EPISODE_COUNT")
    if locked and (not confirm_locked or count != maximum):
        raise ValueError("LOCKBOX_REQUIRES_EXPLICIT_CONFIRMATION_AND_FULL_SAMPLE")
    return [generator, first, count]


def execute(operation, value):
    operations = {
        "catalog.read_selection": lambda: read_selection(value),
        "hf.normalized_text": lambda: normalized_text(value),
        "rml1.simulate": lambda: rml_receipt(value),
        "rokoko.sample_definition": lambda: tournament_sample(**value),
        "eve.may_export_attribute": lambda: value in USAGE,
        "artifact.canonical_json": lambda: canonical(value),
        "artifact.sha256": lambda: hashlib.sha256(str(value).encode()).hexdigest(),
        "knowledge.valid_module": lambda: value in MODULES,
        "finite_nonnegative": lambda: isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value) and value >= 0,
    }
    if operation not in operations: raise ValueError("unknown operation")
    return operations[operation]()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("operation")
    parser.add_argument("value", help="JSON value")
    args = parser.parse_args()
    print(canonical(execute(args.operation, json.loads(args.value))))
