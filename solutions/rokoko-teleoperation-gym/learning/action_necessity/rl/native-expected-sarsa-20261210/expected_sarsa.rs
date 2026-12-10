//! Dependency-free sparse Expected SARSA research kernel.
//! Caller owns observations, legal action masks, rewards and environment safety.
#![forbid(unsafe_code)]
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Error { Shape, Duplicate, InvalidAction, NonFinite, Bounds, Capacity }
const MAX_ACTIONS: usize = 64;
const MAX_FEATURES: usize = 256;
const MAX_WEIGHTS: usize = 1_000_000;

#[derive(Clone, Debug, PartialEq)]
pub struct ExpectedSarsa {
    weights: Vec<BTreeMap<u32, f64>>,
    gamma: f64,
    clip: f64,
    count: usize,
}

fn unit(x: f64) -> bool { x.is_finite() && (0.0..=1.0).contains(&x) }
fn features(fs: &[u32]) -> Result<(), Error> {
    if fs.is_empty() || fs.len() > MAX_FEATURES { return Err(Error::Shape); }
    if fs.iter().copied().collect::<BTreeSet<_>>().len() != fs.len() { return Err(Error::Duplicate); }
    Ok(())
}

impl ExpectedSarsa {
    pub fn new(actions: usize, gamma: f64, clip: f64) -> Result<Self, Error> {
        if !(1..=MAX_ACTIONS).contains(&actions) || !unit(gamma) || !clip.is_finite() || clip <= 0.0 {
            return Err(Error::Bounds);
        }
        Ok(Self { weights: vec![BTreeMap::new(); actions], gamma, clip, count: 0 })
    }
    fn mask(&self, mask: u64) -> Result<(), Error> {
        if mask == 0 || (self.weights.len() < 64 && mask >> self.weights.len() != 0) { return Err(Error::InvalidAction); }
        Ok(())
    }
    fn raw_q(&self, fs: &[u32], action: usize) -> Result<f64, Error> {
        let w = self.weights.get(action).ok_or(Error::InvalidAction)?;
        let mut sum = 0.0;
        for f in fs { sum += w.get(f).copied().unwrap_or(0.0); }
        if !sum.is_finite() { return Err(Error::NonFinite); }
        Ok(sum)
    }
    pub fn q(&self, fs: &[u32], action: usize) -> Result<f64, Error> {
        features(fs)?;
        self.raw_q(fs, action)
    }
    pub fn greedy(&self, fs: &[u32], mask: u64) -> Result<usize, Error> {
        features(fs)?; self.mask(mask)?;
        let mut best = None;
        for a in 0..self.weights.len() {
            if mask & (1u64 << a) == 0 { continue; }
            let q = self.raw_q(fs, a)?;
            if best.is_none_or(|(_, v)| q > v) { best = Some((a, q)); }
        }
        best.map(|(a, _)| a).ok_or(Error::InvalidAction)
    }
    pub fn expected(&self, fs: &[u32], mask: u64, epsilon: f64) -> Result<f64, Error> {
        features(fs)?; self.mask(mask)?;
        if !unit(epsilon) { return Err(Error::Bounds); }
        let mut max = f64::NEG_INFINITY;
        let mut sum = 0.0;
        for a in 0..self.weights.len() {
            if mask & (1u64 << a) != 0 {
                let q = self.raw_q(fs, a)?;
                max = max.max(q); sum += q;
            }
        }
        let value = (1.0 - epsilon) * max + epsilon * sum / f64::from(mask.count_ones());
        if !value.is_finite() { return Err(Error::NonFinite); }
        Ok(value)
    }
    /// Terminal transitions carry no successor and never bootstrap. The caller
    /// supplies the observed action and next legal mask; this is not actuation.
    pub fn update(&mut self, fs: &[u32], action: usize, reward: f64,
                  next: Option<(&[u32], u64)>, alpha: f64, epsilon: f64) -> Result<f64, Error> {
        features(fs)?;
        if !unit(alpha) || !unit(epsilon) || !reward.is_finite() { return Err(Error::Bounds); }
        let before = self.raw_q(fs, action)?;
        let target = match next { None => reward, Some((n, m)) => reward + self.gamma * self.expected(n, m, epsilon)? };
        let raw = target - before;
        if !raw.is_finite() { return Err(Error::NonFinite); }
        let delta = raw.clamp(-self.clip, self.clip);
        let k = alpha / fs.len() as f64;
        let w = &self.weights[action];
        let additional = fs.iter().filter(|f| !w.contains_key(f)).count();
        if self.count + additional > MAX_WEIGHTS { return Err(Error::Capacity); }
        let mut changes = Vec::with_capacity(fs.len());
        for &f in fs {
            let value = w.get(&f).copied().unwrap_or(0.0) + k * delta;
            if !value.is_finite() { return Err(Error::NonFinite); }
            changes.push((f, value));
        }
        self.weights[action].extend(changes);
        self.count += additional;
        Ok(delta)
    }
    pub fn weight_count(&self) -> usize { self.count }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test] fn terminal_and_clipping() {
        let mut q = ExpectedSarsa::new(8, 0.976, 40.0).unwrap();
        assert_eq!(q.update(&[1, 2], 0, 100.0, None, 0.2, 0.3), Ok(40.0));
        assert_eq!(q.q(&[1, 2], 0), Ok(8.0));
        assert_eq!(q.greedy(&[1, 2], 0b110), Ok(1));
        assert_eq!(q.weight_count(), 2);
    }
    #[test] fn masked_expected() {
        let mut q = ExpectedSarsa::new(3, 0.9, 40.0).unwrap();
        q.update(&[1], 0, 10.0, None, 1.0, 0.0).unwrap();
        q.update(&[1], 1, 2.0, None, 1.0, 0.0).unwrap();
        assert!((q.expected(&[1], 0b110, 0.5).unwrap() - 1.5).abs() < 1e-12);
        assert!((q.update(&[2], 2, 1.0, Some((&[1], 0b110)), 1.0, 0.5).unwrap() - 2.35).abs() < 1e-12);
    }
    #[test] fn reject_without_mutation() {
        let mut q = ExpectedSarsa::new(2, 0.9, 40.0).unwrap();
        q.update(&[1], 0, 2.0, None, 0.5, 0.0).unwrap();
        let old = q.clone();
        assert_eq!(q.update(&[1,1], 0, 1.0, None, 0.5, 0.0), Err(Error::Duplicate));
        assert_eq!(q.update(&[1], 2, 1.0, None, 0.5, 0.0), Err(Error::InvalidAction));
        assert_eq!(q.update(&[1], 0, f64::NAN, None, 0.5, 0.0), Err(Error::Bounds));
        assert_eq!(q.update(&[1], 0, 1.0, Some((&[1], 4)), 0.5, 0.0), Err(Error::InvalidAction));
        assert_eq!(q.update(&[1], 0, 1.0, Some((&[], 1)), 0.5, 0.0), Err(Error::Shape));
        assert_eq!(q, old);
    }
    #[test] fn all_64_actions() {
        let mut q = ExpectedSarsa::new(64, 1.0, 40.0).unwrap();
        q.update(&[0], 63, 1.0, None, 1.0, 0.0).unwrap();
        assert_eq!(q.greedy(&[0], 1 << 63), Ok(63));
        assert_eq!(q.expected(&[0], u64::MAX, 1.0), Ok(1.0/64.0));
    }
}

/// Rokoko's observable 2D state only. The simulator/shield is external.
#[derive(Clone, Copy, Debug)]
pub struct Observation {
    pub x: f64, pub y: f64, pub vx: f64, pub vy: f64, pub moving_y: f64,
    pub goal_y: f64, pub static_x: f64, pub static_y: f64,
    pub static_enabled: bool, pub moving_enabled: bool,
    pub age: u32, pub quality: f64, pub deadman: bool,
}
const MOVES: u64 = 0x7f;
const ABORT: usize = 7;
const REOBSERVE: usize = 6;
fn bucket(v: f64, lo: f64, hi: f64, n: u32, offset: f64) -> u32 {
    (((v.clamp(lo, hi) - lo) / (hi - lo) * f64::from(n) + offset).floor() as u32).min(n)
}
// All bins are in 0..=9; a distinct tag disambiguates every feature family.
fn key(tag: u32, a: u32, b: u32, c: u32) -> u32 { (tag << 12) | (a << 8) | (b << 4) | c }
impl Observation {
    pub fn tiles(&self) -> Result<[u32; 22], Error> {
        if ![self.x,self.y,self.vx,self.vy,self.moving_y,self.goal_y,self.static_x,self.static_y,self.quality]
            .iter().all(|v| v.is_finite()) || !unit(self.quality) { return Err(Error::Bounds); }
        let goal = self.goal_y - self.y;
        if !goal.is_finite() { return Err(Error::NonFinite); }
        let xc = bucket(self.x,-0.70,0.86,8,0.0);
        let gx = bucket(goal,-0.50,0.50,8,0.0);
        let vy = bucket(self.vy,-0.37,0.37,5,0.0);
        let vx = bucket(self.vx,-0.37,0.37,4,0.0);
        let yy = bucket(self.y,-0.43,0.43,7,0.0);
        let my = bucket(self.moving_y,-0.31,0.31,5,0.0);
        let near = u32::from(self.static_enabled && (self.x-self.static_x).abs()<0.27);
        let center = u32::from(self.static_enabled && self.static_y.abs()<0.17);
        let st = u32::from(self.static_enabled);
        let mv = u32::from(self.moving_enabled);
        let stale = u32::from(self.quality<0.8 || self.age>7);
        let x2 = bucket(self.x,-0.70,0.86,6,0.45);
        let g2 = bucket(goal,-0.50,0.50,6,0.45);
        let y2 = bucket(self.y,-0.43,0.43,6,0.45);
        Ok([key(0,0,0,0),key(1,xc,0,0),key(2,yy,0,0),key(3,gx,0,0),
            key(4,vx,0,0),key(5,vy,0,0),key(6,xc,gx,0),key(7,xc,vy,0),
            key(8,gx,vy,0),key(9,st,center,0),key(10,bucket(self.static_y,-0.40,0.40,5,0.0),0,0),
            key(11,xc,near,center),key(12,near,center,yy),key(13,mv,my,0),key(14,mv,my,yy),
            key(15,xc,mv,my),key(16,u32::from(self.x>0.32),gx,0),key(17,self.age.min(9),0,0),
            key(18,stale,0,0),key(19,x2,g2,0),key(20,x2,y2,0),
            key(21,y2,bucket(self.moving_y,-0.31,0.31,4,0.45),0)])
    }
    pub fn legal_mask(&self) -> Result<u64, Error> {
        self.tiles()?;
        Ok(if !self.deadman {1 << ABORT} else if self.quality<0.8 || self.age>7 {1 << REOBSERVE} else {MOVES})
    }
    /// A guarded *proposal* only; actual actuation remains outside this module.
    pub fn proposal(&self, policy: &ExpectedSarsa) -> Result<usize, Error> {
        policy.greedy(&self.tiles()?,self.legal_mask()?)
    }
}

#[cfg(test)]
mod adapter_tests {
    use super::*;
    fn obs()->Observation { Observation{x:-0.68,y:0.0,vx:0.0,vy:0.0,moving_y:0.0,goal_y:0.0,
        static_x:-0.1,static_y:0.0,static_enabled:true,moving_enabled:false,age:0,quality:1.0,deadman:true} }
    #[test] fn distinct_tiles() { let fs=obs().tiles().unwrap(); assert_eq!(fs.iter().copied().collect::<BTreeSet<_>>().len(),22); assert_eq!(fs[0],0); }
    #[test] fn guard_priority() {
        let mut o=obs();let q=ExpectedSarsa::new(8,0.976,40.0).unwrap();
        assert_eq!(o.proposal(&q),Ok(0));o.age=8;assert_eq!(o.proposal(&q),Ok(REOBSERVE));
        o.deadman=false;assert_eq!(o.proposal(&q),Ok(ABORT));
        o.quality=f64::NAN;assert_eq!(o.proposal(&q),Err(Error::Bounds));
    }
    #[test] fn shield_aware_bootstrap_excludes_unavailable_actions() {
        let mut o=obs();let mut q=ExpectedSarsa::new(8,0.976,40.0).unwrap();o.quality=0.4;
        let fs=o.tiles().unwrap();q.update(&fs,0,10.0,None,1.0,0.0).unwrap();
        assert_eq!(q.expected(&fs,o.legal_mask().unwrap(),0.2),Ok(0.0));
        assert!(q.expected(&fs,MOVES,0.2).unwrap()>0.0);
    }
}
