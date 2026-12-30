//! Offline Butler evidence-head benchmark delta. No service or authority.
//! Exact verdicts are supplied by the existing source-owner verifier.
//! The generic AXIOM DenseHead supports two layers, not this f64 linear head.
#![forbid(unsafe_code)]
use std::io::{self, Read, Write};
const DIM: usize = 384;
const FEATURES: usize = 4 * DIM + 1;
const MAX_ROWS: usize = 8192;
const MAX_CASES: usize = 1024;
const MAX_BYTES: usize = 64 * 1024 * 1024;
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Verdict {
    Supported = 0,
    Refuted = 1,
    Conflict = 2,
    Unknown = 3,
    Abstain = 4,
}
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Error {
    Format,
    Bounds,
    NonFinite,
    Probability,
}
fn read<const N: usize>(b: &mut &[u8]) -> Result<[u8; N], Error> {
    let (v, rest) = b.split_at_checked(N).ok_or(Error::Format)?;
    *b = rest;
    Ok(v.try_into().map_err(|_| Error::Format)?)
}
fn u(b: &mut &[u8]) -> Result<usize, Error> {
    Ok(u32::from_be_bytes(read(b)?) as usize)
}
fn f(b: &mut &[u8]) -> Result<f64, Error> {
    let v = f64::from_be_bytes(read(b)?);
    if !v.is_finite() || v.abs() > 1e8 {
        Err(Error::NonFinite)
    } else {
        Ok(v)
    }
}
fn reduce(ps: &[[f64; 3]], threshold: f64) -> Result<Verdict, Error> {
    if threshold != 0.5 && threshold != 0.7 {
        return Err(Error::Bounds);
    }
    if ps.len() > 8 {
        return Err(Error::Bounds);
    }
    let (mut support, mut refute) = (false, false);
    for p in ps {
        if p.iter().any(|v| !v.is_finite() || *v < 0. || *v > 1.)
            || (p.iter().sum::<f64>() - 1.).abs() >= 1e-6
        {
            return Err(Error::Probability);
        }
        let m = p.iter().copied().fold(f64::NEG_INFINITY, f64::max);
        if m < threshold || p.iter().filter(|v| **v == m).count() != 1 {
            continue;
        }
        support |= p[0] == m;
        refute |= p[1] == m;
    }
    Ok(match (support, refute) {
        (true, true) => Verdict::Conflict,
        (true, false) => Verdict::Supported,
        (false, true) => Verdict::Refuted,
        _ => Verdict::Unknown,
    })
}
fn score(w: &[f64], bias: [f64; 3], x: &[f64]) -> Result<[f64; 3], Error> {
    if w.len() != 3 * FEATURES || x.len() != FEATURES {
        return Err(Error::Format);
    }
    let mut z = bias;
    for (i, v) in z.iter_mut().enumerate() {
        *v += w[i * FEATURES..(i + 1) * FEATURES]
            .iter()
            .zip(x)
            .map(|(a, b)| a * b)
            .sum::<f64>();
    }
    if z.iter().any(|v| !v.is_finite()) {
        return Err(Error::NonFinite);
    }
    let m = z.iter().copied().fold(f64::NEG_INFINITY, f64::max);
    for v in &mut z {
        *v = (*v - m).exp()
    }
    let sum = z.iter().sum::<f64>();
    if !sum.is_finite() || sum <= 0. {
        return Err(Error::NonFinite);
    }
    for v in &mut z {
        *v /= sum
    }
    Ok(z)
}
// Wire: magic, threshold, 3x1537 coefficients, 3 biases, case count;
// case tag 0=semantic (count + feature rows), 1..5=owner exact verdict.
// Output: magic, case count, each verdict, withheld=1, evaluated count, probabilities.
// No source identity or approval can be inferred from this wire; caller owns admission.
fn run(mut raw: &[u8]) -> Result<Vec<u8>, Error> {
    if raw.len() > MAX_BYTES || read::<8>(&mut raw)? != *b"BUTCORE1" {
        return Err(Error::Format);
    }
    let threshold = f(&mut raw)?;
    if threshold != 0.5 && threshold != 0.7 {
        return Err(Error::Bounds);
    }
    let w = (0..3 * FEATURES)
        .map(|_| f(&mut raw))
        .collect::<Result<Vec<_>, _>>()?;
    let bias = [f(&mut raw)?, f(&mut raw)?, f(&mut raw)?];
    let n = u(&mut raw)?;
    if n == 0 || n > MAX_CASES {
        return Err(Error::Bounds);
    }
    let mut out = b"BUTRES01".to_vec();
    out.extend((n as u32).to_be_bytes());
    let mut total = 0;
    for _ in 0..n {
        let tag = read::<1>(&mut raw)?[0];
        let mut ps = Vec::new();
        let verdict = match tag {
            0 => {
                let k = u(&mut raw)?;
                total += k;
                if k > 8 || total > MAX_ROWS {
                    return Err(Error::Bounds);
                }
                for _ in 0..k {
                    let x = (0..FEATURES)
                        .map(|_| f(&mut raw))
                        .collect::<Result<Vec<_>, _>>()?;
                    ps.push(score(&w, bias, &x)?)
                }
                reduce(&ps, threshold)?
            }
            1 => Verdict::Supported,
            2 => Verdict::Refuted,
            3 => Verdict::Conflict,
            4 => Verdict::Unknown,
            5 => Verdict::Abstain,
            _ => return Err(Error::Format),
        };
        out.extend([verdict as u8, 1, ps.len() as u8]);
        for p in ps {
            for v in p {
                out.extend(v.to_be_bytes())
            }
        }
    }
    if !raw.is_empty() {
        return Err(Error::Format);
    }
    Ok(out)
}
fn main() {
    let mut raw = Vec::new();
    if io::stdin()
        .take((MAX_BYTES + 1) as u64)
        .read_to_end(&mut raw)
        .is_err()
    {
        std::process::exit(2)
    }
    match run(&raw) {
        Ok(out) => {
            if io::stdout().write_all(&out).is_err() {
                std::process::exit(2)
            }
        }
        Err(e) => {
            eprintln!("Butler Core refused: {e:?}");
            std::process::exit(2)
        }
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    fn wire(n: u32) -> Vec<u8> {
        let mut b = b"BUTCORE1".to_vec();
        b.extend(0.5f64.to_be_bytes());
        b.extend(vec![0; 8 * (3 * FEATURES + 3)]);
        b.extend(n.to_be_bytes());
        b
    }
    #[test]
    fn complete_exact_route_no_model_call() {
        let mut b = wire(5);
        b.extend([1, 2, 3, 4, 5]);
        let r = run(&b).unwrap();
        assert_eq!(&r[12..], &[0, 1, 0, 1, 1, 0, 2, 1, 0, 3, 1, 0, 4, 1, 0]);
    }
    #[test]
    fn conflict_and_order() {
        let s = [0.9, 0.05, 0.05];
        let r = [0.05, 0.9, 0.05];
        assert_eq!(reduce(&[s, r], 0.5), Ok(Verdict::Conflict));
        assert_eq!(reduce(&[r, s], 0.7), Ok(Verdict::Conflict));
        assert_eq!(reduce(&[s, s], 0.7), Ok(Verdict::Supported));
    }
    #[test]
    fn empty_tie_and_unknown() {
        for p in [
            vec![],
            vec![[0.5, 0.5, 0.]],
            vec![[0.1, 0.1, 0.8]],
            vec![[0.4, 0.3, 0.3]],
        ] {
            assert_eq!(reduce(&p, 0.5), Ok(Verdict::Unknown));
        }
    }
    #[test]
    fn invalid_vectors() {
        for p in [
            [f64::NAN, 0., 1.],
            [-0.1, 0.5, 0.6],
            [0.5, 0.5, 0.5],
            [f64::INFINITY, 0., 0.],
        ] {
            assert_eq!(reduce(&[p], 0.5), Err(Error::Probability))
        }
        assert!(reduce(&[], 0.6).is_err());
    }
    #[test]
    fn stable_softmax() {
        let p = score(
            &vec![0.; 3 * FEATURES],
            [1000., 999., 998.],
            &[0.; FEATURES],
        )
        .unwrap();
        assert!(p[0] > p[1] && p[1] > p[2]);
        assert!((p.iter().sum::<f64>() - 1.).abs() < 1e-15);
    }
    #[test]
    fn malformed_wire() {
        let mut b = wire(1);
        b.push(8);
        assert!(run(&b).is_err());
        b.pop();
        b.push(1);
        b.push(0);
        assert!(run(&b).is_err());
        assert!(run(&b[..5]).is_err());
        assert!(run(&wire(0)).is_err());
    }
    #[test]
    fn row_bounds_and_atomic_refusal() {
        let mut b = wire(2);
        b.extend([1, 0]);
        b.extend(9u32.to_be_bytes());
        assert_eq!(run(&b), Err(Error::Bounds));
    }
    #[test]
    fn nonfinite_weights() {
        let mut b = wire(1);
        b.extend([1]);
        b[16..24].copy_from_slice(&f64::NAN.to_be_bytes());
        assert_eq!(run(&b), Err(Error::NonFinite));
    }
    #[test]
    fn zero_head_unknown() {
        let mut b = wire(1);
        b.push(0);
        b.extend(1u32.to_be_bytes());
        b.extend(vec![0; 8 * FEATURES]);
        let out = run(&b).unwrap();
        assert_eq!(&out[12..15], &[3, 1, 1]);
    }
}
