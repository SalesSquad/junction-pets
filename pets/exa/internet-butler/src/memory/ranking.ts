const tokens = (s: string) => (s.toLowerCase().normalize("NFKC").match(/[\p{L}\p{N}]{2,}/gu) ?? []);

export function bm25(query: string, docs: Array<{ id: string; text: string }>, k1 = 1.2, b = 0.75): Map<string, number> {
  const q = new Set(tokens(query));
  if (!q.size) return new Map();
  const df = new Map<string, number>();
  let total = 0;
  // Retain only query-term counts; each document is scanned once.
  const stats = docs.map(d => {
    const t = tokens(d.text);
    total += t.length;
    const counts = new Map<string, number>();
    for (const w of t) if (q.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
    for (const w of counts.keys()) df.set(w, (df.get(w) ?? 0) + 1);
    return { length: t.length, counts };
  });
  const avg = total / Math.max(1, docs.length);
  const idfs = new Map([...df].map(([w, n]) => [w, Math.log(1 + (docs.length - n + 0.5) / (n + 0.5))]));
  const scores = new Map<string, number>();
  docs.forEach((d, i) => {
    const t = stats[i]!;
    let s = 0;
    for (const w of q) {
      const f = t.counts.get(w) ?? 0;
      if (!f) continue;
      const idf = idfs.get(w)!;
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
