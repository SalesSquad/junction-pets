//! Butler independent, research-only statistical oracle. No release authority.
//! Input TSV: split, id, family, source_sha256, question_sha256, gold, verdict.
//! A verified adapter must join the frozen manifest and predictions first.
//! This oracle supplements (never replaces) gpu/portfolio_qualification.py V4.
use std::collections::{BTreeMap, BTreeSet};
use std::io::{self, Read};

const HEADER: &str = "split\tid\tfamily\tsource_sha256\tquestion_sha256\tgold\tverdict";
const MAX_ROWS: usize = 200_000;
const MAX_BYTES: u64 = 128 * 1024 * 1024;

// Exact binomial lower tail, evaluated in log space. At the risk limit p,
// P(X<=errors) <= alpha iff the one-sided Clopper-Pearson upper bound <= p.
// A small conservative margin avoids promoting a floating-point boundary.
fn risk_pass(n: usize, errors: usize, p: f64, alpha: f64) -> bool {
    if n == 0 || n > MAX_ROWS || errors >= n || !(0.0 < p && p < 1.0 && 0.0 < alpha && alpha < 1.0) { return false; }
    let mut term = n as f64 * (-p).ln_1p();
    let mut sum = term;
    for k in 1..=errors {
        term += ((n-k+1) as f64).ln() - (k as f64).ln() + p.ln() - (-p).ln_1p();
        let hi = sum.max(term);
        sum = hi + (sum.min(term)-hi).exp().ln_1p();
    }
    sum.is_finite() && sum <= alpha.ln() - 1e-10
}

#[derive(Default)]
struct Counts<'a> { accepted: usize, errors: usize, families: BTreeMap<&'a str, bool> }
impl<'a> Counts<'a> {
    fn add(&mut self, family: &'a str, error: bool) {
        self.accepted += 1;
        self.errors += usize::from(error);
        *self.families.entry(family).or_default() |= error;
    }
    fn bad_families(&self) -> usize { self.families.values().filter(|&&bad| bad).count() }
    fn pass(&self, pct: usize, p: f64, alpha: f64) -> bool {
        self.accepted > 0 && self.errors * 100 <= self.accepted * pct && risk_pass(self.families.len(), self.bad_families(), p, alpha)
    }
}
#[derive(Default)]
struct Split<'a> { rows: usize, known: usize, decisive_known: usize, support: Counts<'a>, contradiction: Counts<'a>, unknown: Counts<'a> }
fn id(s: &str) -> bool { !s.is_empty() && s.len() <= 256 && s.trim() == s && !s.chars().any(char::is_control) }
fn digest(s: &str) -> bool { s.len() == 64 && s.bytes().all(|b| b.is_ascii_digit() || (b'a'..=b'f').contains(&b)) }
fn assess(input: &str) -> Result<(bool, String), &'static str> {
    let mut lines = input.lines();
    if lines.next() != Some(HEADER) { return Err("header"); }
    let mut splits: BTreeMap<&str, Split> = BTreeMap::new();
    let (mut ids, mut questions) = (BTreeSet::new(), BTreeSet::new());
    let (mut families, mut sources) = (BTreeMap::new(), BTreeMap::new());
    for (i, line) in lines.enumerate() {
        if i >= MAX_ROWS { return Err("row_limit"); }
        let f: Vec<_> = line.split('\t').collect();
        let [split, cid, family, source, question, gold, verdict] = f[..] else { return Err("row_shape"); };
        if !matches!(split, "cal" | "test") || !id(cid) || !id(family) || !digest(source) || !digest(question) || !matches!(gold, "supported" | "contradicted" | "unknown") || !matches!(verdict, "supported" | "contradicted" | "unknown" | "abstain") { return Err("row_value"); }
        if !ids.insert(cid) || !questions.insert((source, question)) || *families.entry(family).or_insert(split) != split || *sources.entry(source).or_insert((split, family)) != (split, family) { return Err("duplicate_or_leakage"); }
        let s = splits.entry(split).or_default();
        s.rows += 1;
        let decisive = matches!(verdict, "supported" | "contradicted");
        if gold == "unknown" { s.unknown.add(family, decisive); } else { s.known += 1; s.decisive_known += usize::from(decisive); }
        match verdict {
            "supported" => s.support.add(family, gold != verdict),
            "contradicted" => s.contradiction.add(family, gold != verdict),
            _ => (),
        }
    }
    let mut all = true;
    let mut report = String::new();
    for name in ["cal", "test"] {
        let s = splits.get(name).ok_or("missing_split")?;
        // Retain main V4's stronger 90% known coverage; 75% is not a replacement.
        let coverage = s.known > 0 && s.decisive_known * 100 >= s.known * 90;
        all &= coverage;
        report += &format!("{name} rows={} known={} decisive_known={} coverage_pass={coverage}\n", s.rows, s.known, s.decisive_known);
        // Two answer classes share alpha=.05 by Bonferroni. Unknown safety is a
        // separate one-sided 95% family-risk screen; no joint 95% claim across splits.
        for (label, c, pct, p, alpha) in [("support", &s.support, 5, 0.05, 0.025), ("contradiction", &s.contradiction, 5, 0.05, 0.025), ("unknown", &s.unknown, 1, 0.01, 0.05)] {
            let pass = c.pass(pct, p, alpha);
            all &= pass;
            report += &format!("{name} {label} items={} errors={} families={} bad_families={} pass={pass}\n", c.accepted, c.errors, c.families.len(), c.bad_families());
        }
    }
    Ok((all, report))
}
fn main() {
    let mut input = String::new();
    let result = io::stdin().take(MAX_BYTES+1).read_to_string(&mut input).map_err(|_| "input_read").and_then(|_| if input.len() as u64 > MAX_BYTES { Err("input_limit") } else { assess(&input) });
    match result {
        Ok((pass, report)) => { print!("{report}statistical_screen_pass={pass}\nactivation=false\n"); if !pass { std::process::exit(1); } }
        Err(e) => { eprintln!("invalid={e}\nactivation=false"); std::process::exit(2); }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn fixture(n: usize, fail: bool) -> String {
        let mut out = format!("{HEADER}\n");
        for (j, split) in ["cal", "test"].iter().enumerate() {
            for i in 0..n {
                for (k, gold) in ["supported", "contradicted", "unknown"].iter().enumerate() {
                    let v = if fail && j == 1 && i == 0 && k == 2 { "supported" } else { gold };
                    out += &format!("{split}\t{j}-{i}-{k}\tf{j}-{i}\t{:064x}\t{:064x}\t{gold}\t{v}\n", j*n+i+1, k+1);
                }
            }
        }
        out
    }
    #[test] fn floors() { assert!(!risk_pass(23,0,0.05,0.025)); assert!(!risk_pass(71,0,0.05,0.025)); assert!(risk_pass(72,0,0.05,0.025)); assert!(!risk_pass(72,1,0.05,0.025)); assert!(!risk_pass(298,0,0.01,0.05)); assert!(risk_pass(299,0,0.01,0.05)); }
    #[test] fn exact_small_oracle() {
        for n in 1..=160 { for e in 0..n { for (p,a) in [(0.05_f64,0.025_f64),(0.01,0.05)] {
            let mut c = 1.0; let mut tail = 0.0;
            for k in 0..=e { if k>0 { c *= (n-k+1) as f64/k as f64; } tail += c*p.powi(k as i32)*(1.0-p).powi((n-k) as i32); }
            assert_eq!(risk_pass(n,e,p,a), tail <= a-1e-12, "{n} {e} {p}");
        } } }
    }
    #[test] fn clean_and_bad() { assert!(assess(&fixture(299,false)).unwrap().0); assert!(!assess(&fixture(23,false)).unwrap().0); assert!(!assess(&fixture(299,true)).unwrap().0); }
    #[test] fn abstention_not_coverage() { assert!(!assess(&fixture(299,false).replace("\tsupported\tsupported\n", "\tsupported\tabstain\n")).unwrap().0); }
    #[test] fn malformed_and_leakage() { let x=fixture(2,false); assert!(assess(&x.replace("f1-0", "f0-0")).is_err()); assert!(assess(&x.replace("1-0-0\t", "0-0-0\t")).is_err()); assert!(assess(&x.replace("\tunknown\tunknown", "\tbad\tunknown")).is_err()); assert!(assess(&x.replace(&format!("{:064x}",3), &format!("{:064x}",1))).is_err()); assert!(assess(HEADER).is_err()); assert!(assess(&x.replace("\tunknown\tunknown", "\tunknown\tunknown\textra")).is_err()); }
    #[test] fn family_not_query_count() { let mut c=Counts::default(); for _ in 0..1000 { c.add("one",false); } assert!(!c.pass(5,0.05,0.025)); c.add("one",true); assert_eq!(c.bad_families(),1); }
}
