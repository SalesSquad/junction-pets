"""Deterministic, bounded AST mutations for the existing Python gate campaign."""
import ast
import copy
import hashlib

FLIPS = {ast.Lt: ast.LtE, ast.LtE: ast.Lt, ast.Gt: ast.GtE,
         ast.GtE: ast.Gt, ast.Eq: ast.NotEq, ast.NotEq: ast.Eq,
         ast.Is: ast.IsNot, ast.IsNot: ast.Is, ast.In: ast.NotIn,
         ast.NotIn: ast.In}


def candidates(source, *, exclude=(), limit=256):
    """One AST expression change per variant; no importing or executing code.

    Return unique, compilable variants, with a transparent truncation count.
    Structural deduplication is not proof of semantic non-equivalence.
    """
    if type(limit) is not int or not 1 <= limit <= 256:
        raise ValueError('mutation limit must be 1..256')
    raw = source.encode('utf-8')
    if not 0 < len(raw) <= 128 * 1024:
        raise ValueError('source size outside mutation scope')
    tree = ast.parse(source)
    offsets = [0]
    for line in raw.splitlines(keepends=True):
        offsets.append(offsets[-1] + len(line))
    def fingerprint(t):
        return hashlib.sha256(ast.dump(t, include_attributes=False).encode()).hexdigest()
    seen = {fingerprint(tree), *(fingerprint(ast.parse(s)) for s in exclude)}
    out = []
    total = 0
    attempts = 0
    nodes = sorted((n for n in ast.walk(tree) if isinstance(n, ast.expr)),
                   key=lambda n: (n.lineno, n.col_offset, n.end_lineno, n.end_col_offset, type(n).__name__))
    for node in nodes:
        replacements = []
        if isinstance(node, ast.Compare):
            for i, op in enumerate(node.ops):
                replacement = FLIPS.get(type(op))
                if replacement:
                    changed = copy.deepcopy(node)
                    changed.ops[i] = replacement()
                    replacements.append((f'compare-{i}-{type(op).__name__.lower()}', changed))
        elif isinstance(node, ast.BoolOp):
            # Flip a binary connective, or omit one operand of a longer chain.
            if len(node.values) == 2:
                changed = copy.deepcopy(node)
                changed.op = ast.Or() if isinstance(node.op, ast.And) else ast.And()
                replacements.append(('bool-connective', changed))
            for i in range(len(node.values)):
                values = [copy.deepcopy(v) for j,v in enumerate(node.values) if j != i]
                changed = values[0] if len(values) == 1 else ast.BoolOp(op=copy.deepcopy(node.op), values=values)
                replacements.append((f'bool-omit-{i}', changed))
        elif isinstance(node, ast.UnaryOp) and isinstance(node.op, ast.Not):
            replacements.append(('remove-not', copy.deepcopy(node.operand)))
        elif isinstance(node, ast.Constant) and type(node.value) is bool:
            replacements.append(('flip-bool', ast.Constant(not node.value)))
        start = offsets[node.lineno-1] + node.col_offset
        end = offsets[node.end_lineno-1] + node.end_col_offset
        for label, changed in replacements:
            attempts += 1
            if attempts > 1024:
                raise ValueError('mutation generation work limit exceeded')
            replacement = ('(' + ast.unparse(changed) + ')').encode('utf-8')
            text = (raw[:start] + replacement + raw[end:]).decode('utf-8')
            try:
                parsed = ast.parse(text)
                compile(parsed, '<mutation>', 'exec')
            except SyntaxError:
                # Compilation failures are not credited as mutant detection.
                continue
            key = fingerprint(parsed)
            if key in seen:
                continue
            seen.add(key)
            total += 1
            if len(out) < limit:
                out.append((f'ast-{node.lineno}-{node.col_offset}-{label}-{key[:16]}', text))
    return out, total
