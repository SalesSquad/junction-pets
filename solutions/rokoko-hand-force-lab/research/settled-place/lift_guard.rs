//! Research-only, replayable readiness check for a simulated grasp.
//! These thresholds are not hardware limits or a safety certification.
#[no_mangle]
pub extern "C" fn stable_sample(
    age_s: f64,
    normal_n: f64,
    contacts: u32,
    relative_speed_mps: f64,
) -> u32 {
    u32::from(
        age_s.is_finite()
            && (0.0..=0.07).contains(&age_s)
            && normal_n.is_finite()
            && (12.0..=46.0).contains(&normal_n)
            && (2..=4).contains(&contacts)
            && relative_speed_mps.is_finite()
            && (0.0..=0.065).contains(&relative_speed_mps),
    )
}
#[no_mangle]
pub extern "C" fn lift_state(stable_count: u32, waited_s: f64) -> u32 {
    if !waited_s.is_finite() || !(0.0..0.85).contains(&waited_s) {
        2 // abstain; stable-count cannot override timeout
    } else if stable_count >= 8 {
        1 // allowed by this diagnostic only
    } else {
        0
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn stable_and_at_bounds() {
        assert_eq!(stable_sample(0.02, 30., 3, 0.02), 1);
        assert_eq!(stable_sample(0.07, 12., 2, 0.065), 1);
    }
    #[test]
    fn stale_slip_and_bad_contact_fail() {
        assert_eq!(stable_sample(0.071, 30., 3, 0.02), 0);
        assert_eq!(stable_sample(0.02, 30., 3, 0.066), 0);
        assert_eq!(stable_sample(0.02, 30., 1, 0.02), 0);
    }
    #[test]
    fn corrupt_and_high_force_fail() {
        assert_eq!(stable_sample(0.02, f64::NAN, 2, 0.01), 0);
        assert_eq!(stable_sample(0.02, 47., 2, 0.02), 0);
        assert_eq!(stable_sample(-0.02, 30., 3, 0.02), 0);
    }
    #[test]
    fn time_and_dwell() {
        assert_eq!(lift_state(7, 0.10), 0);
        assert_eq!(lift_state(8, 0.10), 1);
        assert_eq!(lift_state(100, 0.85), 2);
        assert_eq!(lift_state(100, f64::INFINITY), 2);
    }
}
