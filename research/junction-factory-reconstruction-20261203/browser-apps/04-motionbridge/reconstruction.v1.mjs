export function safetyStep(previous, frame, held = false) {
  if (!frame || !frame.hand || !Number.isFinite(frame.at_ms)) throw Error('invalid frame');
  const hazards = [];
  if (frame.tracking_quality < .8) hazards.push('LOW_TRACKING_CONFIDENCE');
  if (!frame.deadman) hazards.push('DEADMAN_RELEASED');
  if (previous) {
    const dt = frame.at_ms - previous.at_ms;
    if (dt <= 0) throw Error('non-monotonic frame');
    if (dt > 120) hazards.push('STALE_TRACKING');
    const d = Math.hypot(...['x','y','z'].map(k => frame.hand[k] - previous.hand[k]));
    if (d / (dt / 1000) > 1.6) hazards.push('MOTION_RATE_LIMIT');
  }
  return { held: held || hazards.length > 0, hazards, proposal: hazards.length || held ? null : { target: { ...frame.hand }, actuation_authorized: false } };
}
