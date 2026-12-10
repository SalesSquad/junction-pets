//! Offline source-parity driver. Input is a trusted local synthetic trace.
mod expected_sarsa;
use expected_sarsa::{ExpectedSarsa,Observation};
use std::io::{self,BufRead,BufWriter,Write};
fn obs<'a>(s:&mut impl Iterator<Item=&'a str>)->Observation {
    let mut f=|| s.next().unwrap().parse::<f64>().unwrap();
    let (x,y,vx,vy,moving_y,goal_y,static_x,static_y)=(f(),f(),f(),f(),f(),f(),f(),f());
    let (static_enabled,moving_enabled,age,quality,deadman)=(f()!=0.0,f()!=0.0,f() as u32,f(),f()!=0.0);
    Observation{x,y,vx,vy,moving_y,goal_y,static_x,static_y,static_enabled,moving_enabled,age,quality,deadman}
}
fn main(){
    let mut q=ExpectedSarsa::new(8,0.976,40.0).unwrap();
    let mut out=BufWriter::new(io::stdout().lock());
    for line in io::stdin().lock().lines(){
        let line=line.unwrap();let mut s=line.split_whitespace();
        let a=s.next().unwrap().parse::<usize>().unwrap();
        let r=s.next().unwrap().parse::<f64>().unwrap();
        let alpha=s.next().unwrap().parse::<f64>().unwrap();
        let eps=s.next().unwrap().parse::<f64>().unwrap();
        let terminal=s.next().unwrap()=="1";
        let o=obs(&mut s);let n=obs(&mut s);assert!(s.next().is_none());
        let fs=o.tiles().unwrap();let nf=n.tiles().unwrap();let chosen=o.proposal(&q).unwrap();
        let delta=q.update(&fs,a,r,(!terminal).then_some((nf.as_slice(),0x7f)),alpha,eps).unwrap();
        write!(out,"{} {:.17e} {}",chosen,delta,q.weight_count()).unwrap();
        for f in fs {write!(out," {}",f).unwrap();}
        for f in nf {write!(out," {}",f).unwrap();}
        for f in [&fs,&nf] {for a in 0..8 {write!(out," {:.17e}",q.q(f,a).unwrap()).unwrap();}}
        writeln!(out).unwrap();
    }
}
