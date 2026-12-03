const tokens = (s: string) => (s.toLowerCase().normalize("NFKC").match(/[\p{L}\p{N}]{2,}/gu) ?? []);

export function bm25(query: string, docs: Array<{ id: string; text: string }>, k1 = 1.2, b = 0.75): Map<string, number> {
  const q = [...new Set(tokens(query))];
  const toks = docs.map((d) => tokens(d.text));
  const avg = toks.reduce((s, t) => s + t.length, 0) / Math.max(1, toks.length);
  const df = new Map<string, number>();
  for (const t of toks) for (const w of new Set(t)) df.set(w, (df.get(w) ?? 0) + 1);
  const scores = new Map<string, number>();
  docs.forEach((d, i) => {
    const t = toks[i]!;
    let s = 0;
    for (const w of q) {
      const f = t.filter((x) => x === w).length;
      if (!f) continue;
      const idf = Math.log(1 + (docs.length - (df.get(w) ?? 0) + 0.5) / ((df.get(w) ?? 0) + 0.5));
      s += (idf * f * (k1 + 1)) / (f + k1 * (1 - b + (b * t.length) / avg));
    }
    if (s > 0) scores.set(d.id, s);
  });
  return scores;
}


/** Stable rank fusion; a repeated identifier cannot accumulate votes in one lane. */
export function reciprocalRankFusion(lanes: readonly (readonly string[])[], k = 60): Array<[string, number]> {
  if (!Number.isFinite(k) || k <= 0) throw new Error("positive finite RRF constant required");
  const scores = new Map<string, number>();
  for (const lane of lanes) {
    const seen = new Set<string>();
    for (const id of lane) {
      if (seen.has(id)) continue;
      seen.add(id);
      scores.set(id, (scores.get(id) ?? 0) + 1 / (k + seen.size));
    }
  }
  return [...scores].sort((a,b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}

export function lexicalRank(query: string, docs: Array<{id:string;text:string}>): string[] {
  return [...bm25(query,docs)].sort((a,b)=>b[1]-a[1]||(a[0]<b[0]?-1:a[0]>b[0]?1:0)).map(([id])=>id);
}
